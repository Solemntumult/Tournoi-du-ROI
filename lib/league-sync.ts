import { and, asc, eq, inArray } from "drizzle-orm";
import { requireDb } from "@/db";
import {
  auditLogs,
  challengerLeagues,
  challengerMatches,
  challengerPlayers,
  challengerRounds,
  syncStates,
  throneDuels,
} from "@/db/schema";
import type { ForfeitedGameSummary } from "./forfeit-notifications";
import {
  LEAGUE_MIN_PLAYERS,
  generateDoubleRoundRobinSchedule,
  isLeagueRoundComplete,
  planLeagueScheduleDates,
} from "./league-schedule";
import {
  getLeagueNoShowKey,
  getLeagueNoShowKeysForMatch,
  getLeaguePauseKey,
  loadLeagueOverview,
  parseLeagueNoShowKey,
} from "./league-data";
import {
  LichessApiError,
  LichessRateLimitError,
  cancelChallenge,
  createOpenChallenge,
  exportGame,
  exportGamesByIds,
  fetchChallengeStatus,
  fetchUsersStatus,
  isLichessGameFinished,
  normalizeLichessResult,
} from "./lichess";
import { evaluateNoShow } from "./no-show";
import { getCurrentReigningKing } from "./throne";

const MIN_SYNC_INTERVAL_MS = 15 * 1000;
const LOCK_DURATION_MS = 25 * 1000;
const RATE_LIMIT_WAIT_MS = 60 * 1000;

export interface LeagueSyncResult {
  synced: boolean;
  paused?: boolean;
  reason?: string;
  checkedGames: number;
  updatedGames: number;
  createdChallenges: number;
  completedRounds: number;
  forfeitedGames?: ForfeitedGameSummary[];
  createdDuelId?: string | null;
  rateLimited: boolean;
}

async function acquireLeagueSyncLock(
  key: string,
  force: boolean
): Promise<{ acquired: boolean; reason?: string }> {
  const db = requireDb();
  const now = new Date();

  const [existing] = await db
    .select()
    .from(syncStates)
    .where(eq(syncStates.key, key))
    .limit(1);

  if (existing) {
    if (existing.rateLimitedUntil && existing.rateLimitedUntil > now) {
      return {
        acquired: false,
        reason: "Limite de débit Lichess active (attente d'une minute).",
      };
    }
    if (existing.lockedUntil && existing.lockedUntil > now) {
      return {
        acquired: false,
        reason: "Synchronisation déjà en cours.",
      };
    }
    if (
      !force &&
      existing.lastSyncedAt &&
      now.getTime() - existing.lastSyncedAt.getTime() < MIN_SYNC_INTERVAL_MS
    ) {
      return {
        acquired: false,
        reason: "Synchronisation récente (délai minimal de 15 s).",
      };
    }
  }

  const lockedUntil = new Date(now.getTime() + LOCK_DURATION_MS);
  if (existing) {
    await db
      .update(syncStates)
      .set({ lockedUntil, updatedAt: now })
      .where(eq(syncStates.key, key));
  } else {
    await db.insert(syncStates).values({
      key,
      lockedUntil,
      updatedAt: now,
    });
  }

  return { acquired: true };
}

async function releaseLeagueSyncLock(
  key: string,
  options?: { rateLimitedSeconds?: number }
): Promise<void> {
  const db = requireDb();
  const now = new Date();
  const rateLimitedUntil = options?.rateLimitedSeconds
    ? new Date(
        now.getTime() +
          Math.max(RATE_LIMIT_WAIT_MS, options.rateLimitedSeconds * 1000)
      )
    : null;

  await db
    .update(syncStates)
    .set({
      lastSyncedAt: now,
      lockedUntil: null,
      ...(rateLimitedUntil ? { rateLimitedUntil } : {}),
      updatedAt: now,
    })
    .where(eq(syncStates.key, key));
}

export async function isLeaguePaused(leagueId: string): Promise<boolean> {
  const db = requireDb();
  const [row] = await db
    .select({ key: syncStates.key })
    .from(syncStates)
    .where(eq(syncStates.key, getLeaguePauseKey(leagueId)))
    .limit(1);
  return Boolean(row);
}

export async function getPausedLeagueIds(
  leagueIds: readonly string[]
): Promise<Set<string>> {
  if (leagueIds.length === 0) return new Set();
  const db = requireDb();
  const keys = leagueIds.map((id) => getLeaguePauseKey(id));
  const rows = await db
    .select({ key: syncStates.key })
    .from(syncStates)
    .where(inArray(syncStates.key, keys));

  const paused = new Set<string>();
  for (const row of rows) {
    if (row.key.startsWith("leaguepause:")) {
      paused.add(row.key.slice("leaguepause:".length));
    }
  }
  return paused;
}

export async function setLeaguePaused(
  leagueId: string,
  paused: boolean,
  reason?: string
): Promise<{ paused: boolean; resetExpiredMatches: number }> {
  const db = requireDb();
  const [league] = await db
    .select({ id: challengerLeagues.id, status: challengerLeagues.status })
    .from(challengerLeagues)
    .where(eq(challengerLeagues.id, leagueId))
    .limit(1);

  if (!league) {
    throw new Error("Ligue introuvable.");
  }
  if (league.status === "terminee") {
    throw new Error("Une ligue terminée ne peut pas être mise en pause.");
  }

  const pauseKey = getLeaguePauseKey(leagueId);
  const now = new Date();
  let resetExpiredMatches = 0;

  if (paused) {
    const [existing] = await db
      .select({ key: syncStates.key })
      .from(syncStates)
      .where(eq(syncStates.key, pauseKey))
      .limit(1);

    if (existing) {
      await db
        .update(syncStates)
        .set({ updatedAt: now })
        .where(eq(syncStates.key, pauseKey));
    } else {
      await db.insert(syncStates).values({ key: pauseKey, updatedAt: now });
    }
  } else {
    await db.delete(syncStates).where(eq(syncStates.key, pauseKey));

    const matchRows = await db
      .select({ id: challengerMatches.id })
      .from(challengerMatches)
      .where(eq(challengerMatches.leagueId, leagueId));

    if (matchRows.length > 0) {
      const noShowKeys = matchRows.flatMap((m) =>
        getLeagueNoShowKeysForMatch(m.id)
      );
      await db.delete(syncStates).where(inArray(syncStates.key, noShowKeys));

      const updated = await db
        .update(challengerMatches)
        .set({
          status: "a_creer",
          lichessGameId: null,
          lichessUrl: null,
          lichessStatus: null,
          expiresAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(challengerMatches.leagueId, leagueId),
            eq(challengerMatches.status, "expiree")
          )
        )
        .returning({
          id: challengerMatches.id,
          roundId: challengerMatches.roundId,
        });
      resetExpiredMatches = updated.length;

      // Rouvre défensivement les journées éventuellement marquées `termine`
      // contenant des matchs expirés qui viennent d'être remis en `a_creer`.
      const affectedRoundIds = Array.from(
        new Set(updated.map((m) => m.roundId))
      );
      if (affectedRoundIds.length > 0) {
        await db
          .update(challengerRounds)
          .set({ status: "en_cours", updatedAt: now })
          .where(
            and(
              inArray(challengerRounds.id, affectedRoundIds),
              eq(challengerRounds.status, "termine")
            )
          );
      }
    }
  }

  await db.insert(auditLogs).values({
    tournamentId: null,
    action: paused ? "pause_league" : "resume_league",
    entityType: "league",
    entityId: leagueId,
    reason: reason?.trim() || null,
    details: { status: league.status, resetExpiredMatches },
  });

  return { paused, resetExpiredMatches };
}

/**
 * Clôture les inscriptions, génère le calendrier aller-retour complet sur le mois
 * et planifie toutes les journées avec leur date/heure officielle.
 */
export async function launchChallengerLeague(leagueId: string): Promise<{
  launched: boolean;
  alreadyStarted: boolean;
  totalRounds: number;
  totalMatches: number;
  createdChallenges: number;
  rateLimited: boolean;
}> {
  const db = requireDb();

  const [league] = await db
    .select()
    .from(challengerLeagues)
    .where(eq(challengerLeagues.id, leagueId))
    .limit(1);

  if (!league) {
    throw new Error("Ligue introuvable.");
  }

  if (league.status !== "inscriptions") {
    return {
      launched: false,
      alreadyStarted: true,
      totalRounds: 0,
      totalMatches: 0,
      createdChallenges: 0,
      rateLimited: false,
    };
  }

  if (await isLeaguePaused(leagueId)) {
    throw new Error(
      "La ligue est en pause. Reprenez-la avant de générer le calendrier."
    );
  }

  const registered = await db
    .select()
    .from(challengerPlayers)
    .where(eq(challengerPlayers.leagueId, leagueId))
    .orderBy(asc(challengerPlayers.createdAt));

  if (registered.length < LEAGUE_MIN_PLAYERS) {
    throw new Error(
      `Il faut au moins ${LEAGUE_MIN_PLAYERS} joueurs inscrits pour lancer la Ligue des Challengers.`
    );
  }

  const effectiveStart =
    league.startsAt.getTime() < Date.now() ? new Date() : league.startsAt;
  const plan = planLeagueScheduleDates({
    playerCount: registered.length,
    startsAt: effectiveStart,
    endsAt: league.endsAt,
    matchDays: league.matchDays,
    matchTimeHour: league.matchTimeHour,
    matchTimeMinute: league.matchTimeMinute,
    timezoneOffsetMinutes: league.timezoneOffsetMinutes,
    allowDoubleHeader: league.allowDoubleHeader,
    gracePeriodMinutes: league.gracePeriodMinutes,
    roundWindowHours: league.roundWindowHours,
  });

  if (!plan.valid) {
    throw new Error(
      plan.reason ??
        "Impossible de planifier les journées sur la période définie."
    );
  }

  // Verrou atomique : un seul appel peut passer inscriptions -> en_cours.
  const [claimed] = await db
    .update(challengerLeagues)
    .set({ status: "en_cours", updatedAt: new Date() })
    .where(
      and(
        eq(challengerLeagues.id, leagueId),
        eq(challengerLeagues.status, "inscriptions")
      )
    )
    .returning({ id: challengerLeagues.id });

  if (!claimed) {
    return {
      launched: false,
      alreadyStarted: true,
      totalRounds: 0,
      totalMatches: 0,
      createdChallenges: 0,
      rateLimited: false,
    };
  }

  // Mélange léger côté serveur pour le tirage des numéros de calendrier.
  const shuffled = [...registered].sort(() => Math.random() - 0.5);
  const schedule = generateDoubleRoundRobinSchedule(shuffled);
  let totalMatches = 0;

  for (const round of schedule.rounds) {
    const slot = plan.slots.find((s) => s.roundNumber === round.round);
    if (!slot) continue;

    const [insertedRound] = await db
      .insert(challengerRounds)
      .values({
        leagueId,
        roundNumber: round.round,
        opensAt: slot.opensAt,
        scheduledAt: slot.scheduledAt,
        graceEndsAt: slot.graceEndsAt,
        closesAt: slot.closesAt,
        status: "a_jouer",
      })
      .returning();

    if (round.pairings.length > 0 && insertedRound) {
      await db.insert(challengerMatches).values(
        round.pairings.map((p) => ({
          leagueId,
          roundId: insertedRound.id,
          roundNumber: round.round,
          whitePlayerId: p.white.id,
          blackPlayerId: p.black.id,
          status: "a_creer" as const,
        }))
      );
      totalMatches += round.pairings.length;
    }
  }

  await db.insert(auditLogs).values({
    tournamentId: null,
    action: "launch_league",
    entityType: "league",
    entityId: leagueId,
    reason: null,
    details: {
      playerCount: registered.length,
      totalRounds: schedule.totalRounds,
      totalMatches,
    },
  });

  let createdChallenges = 0;
  let rateLimited = false;
  try {
    const opened = await openDueLeagueRounds(leagueId);
    createdChallenges = opened.createdChallenges;
    rateLimited = opened.rateLimited;
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      rateLimited = true;
    }
  }

  return {
    launched: true,
    alreadyStarted: false,
    totalRounds: schedule.totalRounds,
    totalMatches,
    createdChallenges,
    rateLimited,
  };
}

/**
 * Crée les défis Lichess pour toutes les journées dont l'heure d'ouverture (`opensAt`)
 * est atteinte et qui contiennent encore des matchs `a_creer`.
 */
export async function openDueLeagueRounds(
  leagueId: string,
  options?: { forceRoundNumber?: number }
): Promise<{ createdChallenges: number; rateLimited: boolean }> {
  const db = requireDb();

  const [league] = await db
    .select()
    .from(challengerLeagues)
    .where(eq(challengerLeagues.id, leagueId))
    .limit(1);

  if (!league || league.status !== "en_cours") {
    return { createdChallenges: 0, rateLimited: false };
  }

  if (await isLeaguePaused(leagueId)) {
    return { createdChallenges: 0, rateLimited: false };
  }

  const [rounds, playerRows] = await Promise.all([
    db
      .select()
      .from(challengerRounds)
      .where(eq(challengerRounds.leagueId, leagueId))
      .orderBy(asc(challengerRounds.roundNumber)),
    db
      .select()
      .from(challengerPlayers)
      .where(eq(challengerPlayers.leagueId, leagueId)),
  ]);

  const playerMap = new Map(playerRows.map((p) => [p.id, p]));
  const now = new Date();
  let createdChallenges = 0;
  let rateLimited = false;
  let highestOpenedRound = league.currentRound;

  const dueRounds = rounds.filter((r) => {
    if (options?.forceRoundNumber !== undefined) {
      return r.roundNumber === options.forceRoundNumber;
    }
    if (r.status === "termine" || r.status === "annule") return false;
    return r.opensAt.getTime() <= now.getTime();
  });

  for (const round of dueRounds) {
    if (rateLimited) break;

    const roundMatches = await db
      .select()
      .from(challengerMatches)
      .where(eq(challengerMatches.roundId, round.id))
      .orderBy(asc(challengerMatches.createdAt));

    const pendingToCreate = roundMatches.filter(
      (m) => m.status === "a_creer" && !m.lichessGameId
    );

    if (pendingToCreate.length === 0) {
      if (round.status === "a_jouer") {
        await db
          .update(challengerRounds)
          .set({ status: "en_cours", updatedAt: now })
          .where(eq(challengerRounds.id, round.id));
      }
      highestOpenedRound = Math.max(highestOpenedRound, round.roundNumber);
      continue;
    }

    const expiresAtMs = Math.max(
      now.getTime() + 60 * 60 * 1000,
      round.closesAt.getTime()
    );

    for (const match of pendingToCreate) {
      const white = playerMap.get(match.whitePlayerId);
      const black = playerMap.get(match.blackPlayerId);
      if (!white || !black) continue;

      try {
        const challenge = await createOpenChallenge({
          whiteUsername: white.lichessUsernameDisplay,
          blackUsername: black.lichessUsernameDisplay,
          clockLimitSeconds: league.clockLimitSeconds,
          clockIncrementSeconds: league.clockIncrementSeconds,
          rated: league.rated,
          expiresAtMs,
          name: `${league.name} - Journée ${round.roundNumber}`,
        });

        await db
          .update(challengerMatches)
          .set({
            lichessGameId: challenge.id,
            lichessUrl: challenge.url,
            lichessStatus: "created",
            status: "creee",
            expiresAt: new Date(expiresAtMs),
            updatedAt: new Date(),
          })
          .where(eq(challengerMatches.id, match.id));

        createdChallenges += 1;
      } catch (err) {
        if (err instanceof LichessRateLimitError) {
          rateLimited = true;
          break;
        }
        throw err;
      }
    }

    if (round.status === "a_jouer" || !round.challengesCreatedAt) {
      await db
        .update(challengerRounds)
        .set({
          status: "en_cours",
          challengesCreatedAt: round.challengesCreatedAt ?? now,
          updatedAt: now,
        })
        .where(eq(challengerRounds.id, round.id));
    }

    highestOpenedRound = Math.max(highestOpenedRound, round.roundNumber);
  }

  if (highestOpenedRound > league.currentRound) {
    await db
      .update(challengerLeagues)
      .set({ currentRound: highestOpenedRound, updatedAt: new Date() })
      .where(eq(challengerLeagues.id, leagueId));
  }

  return { createdChallenges, rateLimited };
}

/**
 * Applique le forfait automatique (1 minute d'absence sur Lichess) uniquement
 * pour les matchs de Ligue dont le délai de grâce officiel (`graceEndsAt`) est dépassé.
 */
async function processLeagueNoShowForfeits(
  leagueId: string,
  leagueName: string
): Promise<{
  forfeitedGames: number;
  forfeitedSummaries: ForfeitedGameSummary[];
  rateLimited: boolean;
}> {
  const db = requireDb();
  const now = new Date();

  const [rounds, allMatches, playerRows] = await Promise.all([
    db
      .select()
      .from(challengerRounds)
      .where(eq(challengerRounds.leagueId, leagueId)),
    db
      .select()
      .from(challengerMatches)
      .where(eq(challengerMatches.leagueId, leagueId)),
    db
      .select()
      .from(challengerPlayers)
      .where(eq(challengerPlayers.leagueId, leagueId)),
  ]);

  const roundMap = new Map(rounds.map((r) => [r.id, r]));
  const playerMap = new Map(playerRows.map((p) => [p.id, p]));

  const eligibleMatches = allMatches.filter((m) => {
    if (m.status !== "creee") return false;
    const r = roundMap.get(m.roundId);
    return Boolean(r && r.graceEndsAt.getTime() <= now.getTime());
  });

  const allNoShowKeys = allMatches.flatMap((m) =>
    getLeagueNoShowKeysForMatch(m.id)
  );
  const existingRows =
    allNoShowKeys.length > 0
      ? await db
          .select()
          .from(syncStates)
          .where(inArray(syncStates.key, allNoShowKeys))
      : [];

  const eligibleIds = new Set(eligibleMatches.map((m) => m.id));
  const staleKeys = existingRows
    .filter((row) => {
      const parsed = parseLeagueNoShowKey(row.key);
      return parsed !== null && !eligibleIds.has(parsed.matchId);
    })
    .map((row) => row.key);

  if (staleKeys.length > 0) {
    await db.delete(syncStates).where(inArray(syncStates.key, staleKeys));
  }

  if (eligibleMatches.length === 0) {
    return { forfeitedGames: 0, forfeitedSummaries: [], rateLimited: false };
  }

  const usernames: string[] = [];
  for (const m of eligibleMatches) {
    const w = playerMap.get(m.whitePlayerId);
    const b = playerMap.get(m.blackPlayerId);
    if (w) usernames.push(w.lichessUsername);
    if (b) usernames.push(b.lichessUsername);
  }

  let statusMap;
  try {
    statusMap = await fetchUsersStatus(usernames);
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      return { forfeitedGames: 0, forfeitedSummaries: [], rateLimited: true };
    }
    return { forfeitedGames: 0, forfeitedSummaries: [], rateLimited: false };
  }

  const timerByMatch = new Map<
    string,
    { absentSide: "white" | "black"; deadlineMs: number | null }
  >();
  for (const row of existingRows) {
    const parsed = parseLeagueNoShowKey(row.key);
    if (!parsed || !eligibleIds.has(parsed.matchId)) continue;
    timerByMatch.set(parsed.matchId, {
      absentSide: parsed.absentSide,
      deadlineMs: row.lockedUntil ? row.lockedUntil.getTime() : null,
    });
  }

  let forfeitedGames = 0;
  const forfeitedSummaries: ForfeitedGameSummary[] = [];
  const nowMs = now.getTime();

  for (const match of eligibleMatches) {
    const white = playerMap.get(match.whitePlayerId);
    const black = playerMap.get(match.blackPlayerId);
    if (!white || !black) continue;

    const whiteOnline = Boolean(
      statusMap.get(white.lichessUsername.toLowerCase())?.online
    );
    const blackOnline = Boolean(
      statusMap.get(black.lichessUsername.toLowerCase())?.online
    );

    const existing = timerByMatch.get(match.id) ?? null;
    const decision = evaluateNoShow({
      whiteOnline,
      blackOnline,
      existingAbsentSide: existing?.absentSide ?? null,
      existingDeadlineMs: existing?.deadlineMs ?? null,
      nowMs,
    });

    const matchKeys = getLeagueNoShowKeysForMatch(match.id);

    if (decision.action === "clear") {
      if (existing) {
        await db.delete(syncStates).where(inArray(syncStates.key, matchKeys));
      }
      continue;
    }

    if (decision.action === "keep") continue;

    if (decision.action === "start") {
      const targetKey = getLeagueNoShowKey(match.id, decision.absentSide);
      const otherKey = getLeagueNoShowKey(
        match.id,
        decision.absentSide === "white" ? "black" : "white"
      );
      await db.delete(syncStates).where(eq(syncStates.key, otherKey));

      const deadline = new Date(decision.deadlineMs);
      const [existingRow] = await db
        .select({ key: syncStates.key })
        .from(syncStates)
        .where(eq(syncStates.key, targetKey))
        .limit(1);

      if (existingRow) {
        await db
          .update(syncStates)
          .set({ lastSyncedAt: now, lockedUntil: deadline, updatedAt: now })
          .where(eq(syncStates.key, targetKey));
      } else {
        await db.insert(syncStates).values({
          key: targetKey,
          lastSyncedAt: now,
          lockedUntil: deadline,
          updatedAt: now,
        });
      }
      continue;
    }

    if (match.lichessGameId) {
      try {
        await cancelChallenge(match.lichessGameId);
      } catch {
        // Best effort.
      }
    }

    await db
      .update(challengerMatches)
      .set({
        status: "terminee",
        result: decision.winnerSide,
        lichessStatus: "forfeit",
        updatedAt: now,
      })
      .where(eq(challengerMatches.id, match.id));
    forfeitedGames += 1;

    await db.delete(syncStates).where(inArray(syncStates.key, matchKeys));

    const absentPlayer = decision.absentSide === "white" ? white : black;
    const presentPlayer = decision.winnerSide === "white" ? white : black;

    await db.insert(auditLogs).values({
      tournamentId: null,
      action: "league_auto_forfeit",
      entityType: "league_match",
      entityId: match.id,
      reason: `Forfait automatique (Ligue) : @${absentPlayer.lichessUsernameDisplay} hors ligne après le délai de grâce alors que @${presentPlayer.lichessUsernameDisplay} était en ligne.`,
      details: {
        leagueId,
        roundNumber: match.roundNumber,
        absentSide: decision.absentSide,
        winnerSide: decision.winnerSide,
      },
    });

    forfeitedSummaries.push({
      gameId: match.id,
      matchId: match.id,
      matchLabel: `${leagueName} — Journée ${match.roundNumber}`,
      winnerId: presentPlayer.id,
      winnerName: presentPlayer.displayName,
      winnerUsername: presentPlayer.lichessUsernameDisplay,
      loserId: absentPlayer.id,
      loserName: absentPlayer.displayName,
      loserUsername: absentPlayer.lichessUsernameDisplay,
      updatedAtIso: now.toISOString(),
    });
  }

  return { forfeitedGames, forfeitedSummaries, rateLimited: false };
}

/**
 * Synchronise une Ligue des Challengers avec Lichess (lancement à l'échéance,
 * ouverture des journées à l'heure prévue, résultats, forfaits après grâce,
 * clôture et génération automatique du Duel pour le Trône en attente).
 */
export async function syncLeague(
  leagueId: string,
  options?: { force?: boolean }
): Promise<LeagueSyncResult> {
  const db = requireDb();
  const lockKey = `league:${leagueId}`;
  const force = options?.force ?? false;

  const lock = await acquireLeagueSyncLock(lockKey, force);
  if (!lock.acquired) {
    return {
      synced: false,
      reason: lock.reason,
      checkedGames: 0,
      updatedGames: 0,
      createdChallenges: 0,
      completedRounds: 0,
      rateLimited: false,
    };
  }

  let checkedGames = 0;
  let updatedGames = 0;
  let createdChallenges = 0;
  let completedRounds = 0;
  let forfeitedGames: ForfeitedGameSummary[] = [];
  let createdDuelId: string | null = null;
  let rateLimited = false;

  try {
    const [league] = await db
      .select()
      .from(challengerLeagues)
      .where(eq(challengerLeagues.id, leagueId))
      .limit(1);

    if (!league) {
      await releaseLeagueSyncLock(lockKey);
      return {
        synced: false,
        reason: "Ligue introuvable.",
        checkedGames: 0,
        updatedGames: 0,
        createdChallenges: 0,
        completedRounds: 0,
        rateLimited: false,
      };
    }

    const paused = await isLeaguePaused(leagueId);

    if (league.status === "inscriptions") {
      if (paused) {
        await releaseLeagueSyncLock(lockKey);
        return {
          synced: true,
          paused: true,
          reason: "Ligue en pause.",
          checkedGames: 0,
          updatedGames: 0,
          createdChallenges: 0,
          completedRounds: 0,
          rateLimited: false,
        };
      }

      const registered = await db
        .select({ id: challengerPlayers.id })
        .from(challengerPlayers)
        .where(eq(challengerPlayers.leagueId, leagueId));

      const closeReached = league.registrationClosesAt.getTime() <= Date.now();
      const startReached = league.startsAt.getTime() <= Date.now();
      const fullReached = registered.length >= league.maxPlayers;

      if (
        registered.length >= LEAGUE_MIN_PLAYERS &&
        ((closeReached && startReached) || (fullReached && startReached))
      ) {
        try {
          const launchRes = await launchChallengerLeague(leagueId);
          createdChallenges += launchRes.createdChallenges;
          if (launchRes.rateLimited) rateLimited = true;
        } catch (err) {
          if (err instanceof LichessRateLimitError) {
            rateLimited = true;
          } else {
            const reason =
              err instanceof Error
                ? err.message
                : "Impossible de lancer automatiquement la ligue.";
            await releaseLeagueSyncLock(lockKey);
            return {
              synced: false,
              reason,
              checkedGames: 0,
              updatedGames: 0,
              createdChallenges: 0,
              completedRounds: 0,
              rateLimited: false,
            };
          }
        }
      }

      await releaseLeagueSyncLock(
        lockKey,
        rateLimited ? { rateLimitedSeconds: 60 } : undefined
      );
      return {
        synced: true,
        checkedGames: 0,
        updatedGames: 0,
        createdChallenges,
        completedRounds: 0,
        rateLimited,
      };
    }

    const activeMatches = await db
      .select()
      .from(challengerMatches)
      .where(
        and(
          eq(challengerMatches.leagueId, leagueId),
          inArray(challengerMatches.status, ["creee", "en_cours"])
        )
      );

    const gameIdsToQuery = activeMatches
      .map((m) => m.lichessGameId)
      .filter((id): id is string => Boolean(id));

    checkedGames = gameIdsToQuery.length;

    if (gameIdsToQuery.length > 0) {
      const exported = await exportGamesByIds(gameIdsToQuery);

      for (const match of activeMatches) {
        if (!match.lichessGameId) continue;
        let remote = exported.get(match.lichessGameId);

        if (!remote && match.status === "creee" && !rateLimited) {
          try {
            const challengeInfo = await fetchChallengeStatus(match.lichessGameId);
            if (challengeInfo?.status === "accepted") {
              await db
                .update(challengerMatches)
                .set({
                  status: "en_cours",
                  lichessStatus: "accepted",
                  updatedAt: new Date(),
                })
                .where(eq(challengerMatches.id, match.id));
              updatedGames += 1;
              continue;
            }
            if (challengeInfo === null) {
              const single = await exportGame(match.lichessGameId);
              if (single) {
                if (isLichessGameFinished(single.status)) {
                  remote = single;
                } else {
                  await db
                    .update(challengerMatches)
                    .set({
                      status: "en_cours",
                      lichessStatus: single.status,
                      updatedAt: new Date(),
                    })
                    .where(eq(challengerMatches.id, match.id));
                  updatedGames += 1;
                  continue;
                }
              }
            }
          } catch (err) {
            if (err instanceof LichessRateLimitError) {
              rateLimited = true;
            }
          }
        }

        if (!remote) {
          if (
            match.status === "creee" &&
            match.expiresAt &&
            match.expiresAt.getTime() < Date.now()
          ) {
            await db
              .update(challengerMatches)
              .set({ status: "expiree", updatedAt: new Date() })
              .where(eq(challengerMatches.id, match.id));
            updatedGames += 1;
          }
          continue;
        }

        if (!isLichessGameFinished(remote.status)) {
          const nextStatus =
            remote.status === "started" || remote.status === "created"
              ? "en_cours"
              : "creee";
          if (
            match.status !== nextStatus ||
            match.lichessStatus !== remote.status
          ) {
            await db
              .update(challengerMatches)
              .set({
                status: nextStatus,
                lichessStatus: remote.status,
                updatedAt: new Date(),
              })
              .where(eq(challengerMatches.id, match.id));
            updatedGames += 1;
          }
          continue;
        }

        const result = normalizeLichessResult(remote);
        if (!result) continue;

        await db
          .update(challengerMatches)
          .set({
            status: "terminee",
            lichessStatus: remote.status,
            result,
            updatedAt: new Date(),
          })
          .where(eq(challengerMatches.id, match.id));
        updatedGames += 1;
      }
    }

    if (paused) {
      await releaseLeagueSyncLock(
        lockKey,
        rateLimited ? { rateLimitedSeconds: 60 } : undefined
      );
      return {
        synced: true,
        paused: true,
        reason: "Ligue en pause.",
        checkedGames,
        updatedGames,
        createdChallenges: 0,
        completedRounds: 0,
        rateLimited,
      };
    }

    if (league.status === "en_cours" && !rateLimited) {
      const opened = await openDueLeagueRounds(leagueId);
      createdChallenges += opened.createdChallenges;
      if (opened.rateLimited) rateLimited = true;
    }

    if (league.status === "en_cours" && !rateLimited) {
      const noShow = await processLeagueNoShowForfeits(leagueId, league.name);
      updatedGames += noShow.forfeitedGames;
      forfeitedGames = noShow.forfeitedSummaries;
      if (noShow.rateLimited) rateLimited = true;
    }

    // Met à jour le statut des journées terminées et vérifie la clôture de la ligue.
    if (league.status === "en_cours") {
      const [roundRows, allMatches] = await Promise.all([
        db
          .select()
          .from(challengerRounds)
          .where(eq(challengerRounds.leagueId, leagueId))
          .orderBy(asc(challengerRounds.roundNumber)),
        db
          .select()
          .from(challengerMatches)
          .where(eq(challengerMatches.leagueId, leagueId)),
      ]);

      for (const round of roundRows) {
        if (round.status === "termine" || round.status === "annule") continue;
        const rMatches = allMatches.filter((m) => m.roundId === round.id);
        const allDone = isLeagueRoundComplete(rMatches.map((m) => m.status));
        if (allDone && round.opensAt.getTime() <= Date.now()) {
          await db
            .update(challengerRounds)
            .set({ status: "termine", updatedAt: new Date() })
            .where(eq(challengerRounds.id, round.id));
          round.status = "termine";
          completedRounds += 1;
        }
      }

      const allRoundsFinished =
        roundRows.length > 0 &&
        roundRows.every((r) => r.status === "termine" || r.status === "annule");

      if (allRoundsFinished) {
        const overview = await loadLeagueOverview(leagueId);
        if (
          overview &&
          overview.standings.length > 0 &&
          !overview.hasFirstPlaceTie
        ) {
          const champion = overview.standings[0]!;
          await db
            .update(challengerLeagues)
            .set({
              status: "terminee",
              championPlayerId: champion.playerId,
              updatedAt: new Date(),
            })
            .where(eq(challengerLeagues.id, leagueId));

          // Crée automatiquement le Duel pour le Trône en attente s'il y a un Roi en titre.
          const [existingDuel] = await db
            .select({ id: throneDuels.id })
            .from(throneDuels)
            .where(eq(throneDuels.leagueId, leagueId))
            .limit(1);

          if (!existingDuel) {
            const king = await getCurrentReigningKing();
            if (
              king &&
              king.lichessUsername !==
                champion.lichessUsernameDisplay.toLowerCase()
            ) {
              const [createdDuel] = await db
                .insert(throneDuels)
                .values({
                  title: `Duel pour le Trône — ${league.name}`,
                  leagueId,
                  sourceTournamentId: king.sourceTournamentId,
                  kingDisplayName: king.displayName,
                  kingLichessUsername: king.lichessUsername,
                  kingLichessUsernameDisplay: king.lichessUsernameDisplay,
                  challengerDisplayName: champion.displayName,
                  challengerLichessUsername:
                    champion.lichessUsernameDisplay.toLowerCase(),
                  challengerLichessUsernameDisplay:
                    champion.lichessUsernameDisplay,
                  clockLimitSeconds: league.clockLimitSeconds,
                  clockIncrementSeconds: league.clockIncrementSeconds,
                  armageddonLimitSeconds: 180,
                  armageddonIncrementSeconds: 2,
                  rated: league.rated,
                  roundWindowHours: 48,
                  status: "en_attente",
                })
                .returning({ id: throneDuels.id });
              createdDuelId = createdDuel?.id ?? null;
            }
          }
        }
      }
    }

    await releaseLeagueSyncLock(
      lockKey,
      rateLimited ? { rateLimitedSeconds: 60 } : undefined
    );

    return {
      synced: true,
      checkedGames,
      updatedGames,
      createdChallenges,
      completedRounds,
      forfeitedGames,
      createdDuelId,
      rateLimited,
    };
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      await releaseLeagueSyncLock(lockKey, {
        rateLimitedSeconds: err.retryAfterSeconds,
      });
      return {
        synced: false,
        reason: err.message,
        checkedGames,
        updatedGames,
        createdChallenges,
        completedRounds,
        rateLimited: true,
      };
    }
    await releaseLeagueSyncLock(lockKey);
    if (err instanceof LichessApiError) {
      return {
        synced: false,
        reason: err.message,
        checkedGames,
        updatedGames,
        createdChallenges,
        completedRounds,
        rateLimited: false,
      };
    }
    throw err;
  }
}

export async function syncAllActiveLeagues(): Promise<
  Array<{ leagueId: string; result: LeagueSyncResult }>
> {
  const db = requireDb();
  const active = await db
    .select({
      id: challengerLeagues.id,
      status: challengerLeagues.status,
      startsAt: challengerLeagues.startsAt,
    })
    .from(challengerLeagues)
    .where(inArray(challengerLeagues.status, ["inscriptions", "en_cours"]));

  const now = Date.now();
  const eligible = active.filter((l) => {
    if (l.status !== "inscriptions") return true;
    return l.startsAt.getTime() <= now;
  });

  const results: Array<{ leagueId: string; result: LeagueSyncResult }> = [];
  for (const l of eligible) {
    const result = await syncLeague(l.id, { force: false });
    results.push({ leagueId: l.id, result });
    if (result.rateLimited) break;
  }
  return results;
}
