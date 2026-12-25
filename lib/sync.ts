import { and, asc, eq, inArray, isNull, like, lte, or } from "drizzle-orm";
import { requireDb } from "@/db";
import {
  auditLogs,
  games,
  groups,
  matches,
  players,
  syncStates,
  tournaments,
} from "@/db/schema";
import { buildBracketTree, PHASE_LABELS, selectQualifiers } from "./bracket";
import { drawGroups } from "./groups";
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
import {
  evaluateNoShow,
  getNoShowKey,
  getNoShowKeysForGame,
  parseNoShowKey,
} from "./no-show";
import type { ForfeitedGameSummary } from "./forfeit-notifications";
import { generateRoundRobinSchedule } from "./round-robin";
import {
  drawArmageddonColors,
  evaluateSeries,
  getSeriesGameColors,
  resolveKnockoutGameSlot,
} from "./series";
import { hasBlockingQualificationTie } from "./standings";
import {
  computeTempoPlan,
  getTempoKey,
  getTempoPrefix,
  type TempoMatchInput,
  type TempoPlan,
} from "./tempo";
import { loadTournamentOverview } from "./tournament-data";
import { computeBracketPlan } from "./tournament-rules";

const MIN_SYNC_INTERVAL_MS = 15 * 1000;
const LOCK_DURATION_MS = 25 * 1000;
const RATE_LIMIT_WAIT_MS = 60 * 1000;
const KNOCKOUT_LOCK_DURATION_MS = 60 * 1000;

export function getKnockoutLockKey(tournamentId: string): string {
  return `knockout:${tournamentId}`;
}

export function getPauseKey(tournamentId: string): string {
  return `pause:${tournamentId}`;
}

/**
 * Supprime les clés de tempo (pauses de repos) d'un tournoi.
 */
async function clearTempoRows(tournamentId: string): Promise<void> {
  const db = requireDb();
  const rows = await db
    .select({ key: syncStates.key })
    .from(syncStates)
    .where(like(syncStates.key, `${getTempoPrefix(tournamentId)}%`));
  if (rows.length > 0) {
    await db
      .delete(syncStates)
      .where(inArray(syncStates.key, rows.map((r) => r.key)));
  }
}

/**
 * Indique si un tournoi est actuellement mis en pause par l'organisateur.
 * Stocké en base dans `sync_state` (clé `pause:<uuid>`) pour rester sans état
 * en mémoire sur Vercel et sans migration de schéma requise.
 */
export async function isTournamentPaused(tournamentId: string): Promise<boolean> {
  const db = requireDb();
  const [row] = await db
    .select({ key: syncStates.key })
    .from(syncStates)
    .where(eq(syncStates.key, getPauseKey(tournamentId)))
    .limit(1);
  return Boolean(row);
}

/**
 * Retourne l'ensemble des identifiants de tournois actuellement en pause.
 */
export async function getPausedTournamentIds(
  tournamentIds: readonly string[]
): Promise<Set<string>> {
  if (tournamentIds.length === 0) return new Set();
  const db = requireDb();
  const keys = tournamentIds.map((id) => getPauseKey(id));
  const rows = await db
    .select({ key: syncStates.key })
    .from(syncStates)
    .where(inArray(syncStates.key, keys));

  const paused = new Set<string>();
  for (const row of rows) {
    if (row.key.startsWith("pause:")) {
      paused.add(row.key.slice("pause:".length));
    }
  }
  return paused;
}

/**
 * Remet en `a_creer` les défis expirés des matchs non terminés d'un tournoi
 * et nettoie les compteurs d'absence associés afin de recréer des liens frais.
 */
async function resetExpiredGamesForTournament(
  tournamentId: string,
  now: Date
): Promise<number> {
  const db = requireDb();
  const tournamentMatches = await db
    .select({ id: matches.id, status: matches.status })
    .from(matches)
    .where(eq(matches.tournamentId, tournamentId));

  const unfinishedMatches = tournamentMatches.filter(
    (m) => m.status === "a_jouer" || m.status === "en_cours"
  );
  if (unfinishedMatches.length === 0) return 0;

  const updated = await db
    .update(games)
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
        inArray(
          games.matchId,
          unfinishedMatches.map((m) => m.id)
        ),
        eq(games.status, "expiree")
      )
    )
    .returning({ id: games.id });

  if (updated.length > 0) {
    const noShowKeys = updated.flatMap((g) => getNoShowKeysForGame(g.id));
    await db.delete(syncStates).where(inArray(syncStates.key, noShowKeys));
  }

  return updated.length;
}

/**
 * Met un tournoi en pause ou le reprend de manière atomique et journalisée.
 * Lors de la reprise, les défis expirés des matchs non terminés repassent en
 * `a_creer` afin que de nouveaux liens Lichess soient créés automatiquement.
 */
export async function setTournamentPaused(
  tournamentId: string,
  paused: boolean,
  reason?: string
): Promise<{ paused: boolean; resetExpiredGames: number }> {
  const db = requireDb();
  const [tournament] = await db
    .select({ id: tournaments.id, status: tournaments.status })
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);

  if (!tournament) {
    throw new Error("Tournoi introuvable.");
  }
  if (tournament.status === "termine") {
    throw new Error("Un tournoi terminé ne peut pas être mis en pause.");
  }

  const pauseKey = getPauseKey(tournamentId);
  const now = new Date();
  let resetExpiredGames = 0;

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
      await db.insert(syncStates).values({
        key: pauseKey,
        updatedAt: now,
      });
    }
  } else {
    await db.delete(syncStates).where(eq(syncStates.key, pauseKey));

    // Nettoie les compteurs d'absence et remet les défis expirés en `a_creer`
    // pour offrir des liens frais et un nouveau délai complet à la reprise.
    const tournamentMatches = await db
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.tournamentId, tournamentId));

    if (tournamentMatches.length > 0) {
      const tournamentGameRows = await db
        .select({ id: games.id })
        .from(games)
        .where(
          inArray(
            games.matchId,
            tournamentMatches.map((m) => m.id)
          )
        );
      if (tournamentGameRows.length > 0) {
        const noShowKeys = tournamentGameRows.flatMap((g) =>
          getNoShowKeysForGame(g.id)
        );
        await db
          .delete(syncStates)
          .where(inArray(syncStates.key, noShowKeys));
      }
    }

    resetExpiredGames = await resetExpiredGamesForTournament(tournamentId, now);
  }

  await db.insert(auditLogs).values({
    tournamentId,
    action: paused ? "pause_tournament" : "resume_tournament",
    entityType: "tournament",
    entityId: tournamentId,
    reason: reason?.trim() || null,
    details: {
      status: tournament.status,
      resetExpiredGames,
    },
  });

  return { paused, resetExpiredGames };
}

export interface SyncResult {
  synced: boolean;
  paused?: boolean;
  reason?: string;
  checkedGames: number;
  updatedGames: number;
  createdChallenges: number;
  completedMatches: number;
  resetExpiredGames?: number;
  forfeitedGames?: ForfeitedGameSummary[];
  rateLimited: boolean;
}

/**
 * Acquiert un verrou en base de données de façon atomique (INSERT ... ON CONFLICT
 * DO UPDATE ... WHERE). Deux requêtes concurrentes ne peuvent pas l'obtenir ensemble.
 */
async function tryAcquireDbLock(
  key: string,
  durationMs: number
): Promise<boolean> {
  const db = requireDb();
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + durationMs);

  const rows = await db
    .insert(syncStates)
    .values({ key, lockedUntil, updatedAt: now })
    .onConflictDoUpdate({
      target: syncStates.key,
      set: { lockedUntil, updatedAt: now },
      setWhere: or(
        isNull(syncStates.lockedUntil),
        lte(syncStates.lockedUntil, now)
      ),
    })
    .returning({ key: syncStates.key });

  return rows.length > 0;
}

async function releaseDbLock(key: string): Promise<void> {
  const db = requireDb();
  await db.delete(syncStates).where(eq(syncStates.key, key));
}

/**
 * Acquiert un verrou en base de données (sync_state) pour respecter
 * le délai minimal de 15 s et la limite HTTP 429 de Lichess.
 */
async function acquireSyncLock(
  key: string,
  force: boolean
): Promise<{ acquired: boolean; reason?: string }> {
  const db = requireDb();
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + LOCK_DURATION_MS);

  const lockConditions = [
    or(isNull(syncStates.lockedUntil), lte(syncStates.lockedUntil, now)),
    or(
      isNull(syncStates.rateLimitedUntil),
      lte(syncStates.rateLimitedUntil, now)
    ),
  ];
  if (!force) {
    lockConditions.push(
      or(
        isNull(syncStates.lastSyncedAt),
        lte(
          syncStates.lastSyncedAt,
          new Date(now.getTime() - MIN_SYNC_INTERVAL_MS)
        )
      )
    );
  }

  const rows = await db
    .insert(syncStates)
    .values({ key, lockedUntil, updatedAt: now })
    .onConflictDoUpdate({
      target: syncStates.key,
      set: { lockedUntil, updatedAt: now },
      setWhere: and(...lockConditions),
    })
    .returning({ key: syncStates.key });

  if (rows.length > 0) {
    return { acquired: true };
  }

  const [existing] = await db
    .select()
    .from(syncStates)
    .where(eq(syncStates.key, key))
    .limit(1);

  if (existing?.rateLimitedUntil && existing.rateLimitedUntil > now) {
    return {
      acquired: false,
      reason: "Limite de débit Lichess active (attente d'une minute).",
    };
  }
  if (existing?.lockedUntil && existing.lockedUntil > now) {
    return {
      acquired: false,
      reason: "Synchronisation déjà en cours.",
    };
  }
  return {
    acquired: false,
    reason: "Synchronisation récente (délai minimal de 15 s).",
  };
}

async function releaseSyncLock(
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

/**
 * Génère les matchs round-robin de toutes les poules si aucun match de poule
 * n'existe encore pour ce tournoi.
 */
export async function ensureGroupMatchesGenerated(
  tournamentId: string
): Promise<{ createdMatches: number; maxRound: number }> {
  const db = requireDb();

  const existing = await db
    .select({ round: matches.round })
    .from(matches)
    .where(and(eq(matches.tournamentId, tournamentId), eq(matches.phase, "poule")));

  if (existing.length > 0) {
    const maxRound = existing.reduce((m, row) => Math.max(m, row.round), 0);
    return { createdMatches: 0, maxRound };
  }

  const [groupRows, playerRows] = await Promise.all([
    db
      .select()
      .from(groups)
      .where(eq(groups.tournamentId, tournamentId))
      .orderBy(asc(groups.name)),
    db
      .select()
      .from(players)
      .where(eq(players.tournamentId, tournamentId))
      .orderBy(asc(players.createdAt)),
  ]);

  let maxRound = 0;
  let totalCreated = 0;

  for (const group of groupRows) {
    const members = playerRows.filter((p) => p.groupId === group.id);
    const schedule = generateRoundRobinSchedule(members);
    maxRound = Math.max(maxRound, schedule.totalRounds);

    for (const round of schedule.rounds) {
      if (round.pairings.length === 0) continue;

      const insertedMatches = await db
        .insert(matches)
        .values(
          round.pairings.map((_, idx) => ({
            tournamentId,
            phase: "poule" as const,
            groupId: group.id,
            round: round.round,
            bracketSlot: idx + 1,
            playerAId: round.pairings[idx]!.white.id,
            playerBId: round.pairings[idx]!.black.id,
            status: "a_jouer" as const,
          }))
        )
        .returning();

      await db.insert(games).values(
        insertedMatches.map((matchRow, idx) => ({
          matchId: matchRow.id,
          gameNumber: 1,
          isArmageddon: false,
          whitePlayerId: round.pairings[idx]!.white.id,
          blackPlayerId: round.pairings[idx]!.black.id,
          status: "a_creer" as const,
        }))
      );

      totalCreated += insertedMatches.length;
    }
  }

  return { createdMatches: totalCreated, maxRound };
}

export interface DrawTournamentResult {
  drawn: boolean;
  alreadyStarted: boolean;
  groups: Array<{
    name: string;
    playerCount: number;
    players: Array<{
      id: string;
      displayName: string;
      lichessUsernameDisplay: string;
    }>;
  }>;
  createdChallenges: number;
  rateLimited: boolean;
  roundOpenError: string | null;
}

/**
 * Effectue le tirage aléatoire des poules de manière atomique et idempotente,
 * ferme les inscriptions, génère le calendrier round-robin et lance aussitôt
 * tous les matchs n°1 (toutes poules confondues) sur Lichess.
 */
export async function drawTournamentGroups(
  tournamentId: string,
  options?: { allowIncomplete?: boolean }
): Promise<DrawTournamentResult> {
  const db = requireDb();
  const allowIncomplete = options?.allowIncomplete ?? false;

  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);

  if (!tournament) {
    throw new Error("Tournoi introuvable.");
  }

  if (tournament.status !== "inscriptions") {
    return {
      drawn: false,
      alreadyStarted: true,
      groups: [],
      createdChallenges: 0,
      rateLimited: false,
      roundOpenError: null,
    };
  }

  if (await isTournamentPaused(tournamentId)) {
    throw new Error(
      "Le tournoi est en pause. Reprenez-le avant de lancer le tirage des poules."
    );
  }

  const existingGroups = await db
    .select({ id: groups.id })
    .from(groups)
    .where(eq(groups.tournamentId, tournamentId))
    .limit(1);

  if (existingGroups.length > 0) {
    return {
      drawn: false,
      alreadyStarted: true,
      groups: [],
      createdChallenges: 0,
      rateLimited: false,
      roundOpenError: null,
    };
  }

  const registeredPlayers = await db
    .select()
    .from(players)
    .where(eq(players.tournamentId, tournamentId))
    .orderBy(asc(players.createdAt));

  if (registeredPlayers.length < tournament.groupCount * 2) {
    throw new Error(
      `Il faut au moins ${tournament.groupCount * 2} joueurs inscrits pour former ${tournament.groupCount} poules.`
    );
  }

  if (!allowIncomplete && registeredPlayers.length !== tournament.playerCount) {
    throw new Error(
      `Seulement ${registeredPlayers.length} joueurs inscrits sur ${tournament.playerCount} prévus. Complétez les inscriptions ou confirmez le lancement anticipé.`
    );
  }

  const plan = computeBracketPlan(
    registeredPlayers.length,
    tournament.groupCount,
    tournament.qualifiersPerGroup
  );
  if (!plan.valid) {
    throw new Error(
      plan.reason ??
        "Le nombre de joueurs inscrits ne permet pas de constituer une phase finale valide."
    );
  }

  // Verrou atomique : un seul appel peut faire passer le tournoi de inscriptions -> poules.
  const [claimed] = await db
    .update(tournaments)
    .set({ status: "poules", updatedAt: new Date() })
    .where(and(eq(tournaments.id, tournamentId), eq(tournaments.status, "inscriptions")))
    .returning({ id: tournaments.id });

  if (!claimed) {
    return {
      drawn: false,
      alreadyStarted: true,
      groups: [],
      createdChallenges: 0,
      rateLimited: false,
      roundOpenError: null,
    };
  }

  const assignments = drawGroups(registeredPlayers, tournament.groupCount);

  const insertedGroups = await db
    .insert(groups)
    .values(
      assignments.map((assignment) => ({
        tournamentId,
        name: assignment.name,
      }))
    )
    .returning();

  const groupByName = new Map(insertedGroups.map((g) => [g.name, g]));

  for (const assignment of assignments) {
    const groupRow = groupByName.get(assignment.name);
    if (!groupRow) continue;
    const playerIds = assignment.players.map((p) => p.id);
    if (playerIds.length > 0) {
      await db
        .update(players)
        .set({ groupId: groupRow.id })
        .where(inArray(players.id, playerIds));
    }
  }

  await db.insert(auditLogs).values({
    tournamentId,
    action: "draw_groups",
    entityType: "tournament",
    entityId: tournamentId,
    reason: null,
    details: {
      playerCount: registeredPlayers.length,
      groupCount: tournament.groupCount,
      automatic: !allowIncomplete && registeredPlayers.length === tournament.playerCount,
      groups: assignments.map((a) => ({
        name: a.name,
        playerIds: a.players.map((p) => p.id),
      })),
    },
  });

  // Génère immédiatement le calendrier et lance tous les matchs n°1 (toutes poules) sur Lichess.
  let createdChallenges = 0;
  let rateLimited = false;
  let roundOpenError: string | null = null;

  try {
    const opened = await openGroupRound(tournamentId, 1);
    createdChallenges = opened.createdChallenges;
    rateLimited = opened.rateLimited;
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      rateLimited = true;
      roundOpenError = err.message;
    } else if (err instanceof Error) {
      roundOpenError = err.message;
    }
  }

  return {
    drawn: true,
    alreadyStarted: false,
    groups: assignments.map((a) => ({
      name: a.name,
      playerCount: a.players.length,
      players: a.players.map((p) => ({
        id: p.id,
        displayName: p.displayName,
        lichessUsernameDisplay: p.lichessUsernameDisplay,
      })),
    })),
    createdChallenges,
    rateLimited,
    roundOpenError,
  };
}

/**
 * Lance simultanément tous les matchs de numéro `requestedRound` (toutes poules
 * confondues) et crée séquentiellement les défis Lichess correspondants
 * pour respecter les limites de débit de l'API Lichess.
 */
export async function openGroupRound(
  tournamentId: string,
  requestedRound?: number
): Promise<{
  round: number;
  createdChallenges: number;
  skippedAlreadyCreated: number;
  rateLimited: boolean;
}> {
  const db = requireDb();

  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);

  if (!tournament) {
    throw new Error("Tournoi introuvable.");
  }
  if (tournament.status !== "poules") {
    throw new Error("Le tournoi n'est pas en phase de poules.");
  }
  if (await isTournamentPaused(tournamentId)) {
    throw new Error(
      "Le tournoi est en pause. Reprenez-le avant de lancer les prochains matchs."
    );
  }

  const { maxRound } = await ensureGroupMatchesGenerated(tournamentId);
  const targetRound = requestedRound ?? tournament.currentGroupRound + 1;

  if (targetRound < 1 || targetRound > maxRound) {
    throw new Error(
      `Numéro de tour invalide (${targetRound}). Matchs disponibles : 1 à ${maxRound}.`
    );
  }

  const roundMatches = await db
    .select()
    .from(matches)
    .where(
      and(
        eq(matches.tournamentId, tournamentId),
        eq(matches.phase, "poule"),
        eq(matches.round, targetRound)
      )
    )
    .orderBy(asc(matches.bracketSlot), asc(matches.createdAt));

  if (roundMatches.length === 0) {
    return {
      round: targetRound,
      createdChallenges: 0,
      skippedAlreadyCreated: 0,
      rateLimited: false,
    };
  }

  const matchIds = roundMatches.map((m) => m.id);
  const matchOrder = new Map(matchIds.map((id, idx) => [id, idx]));
  const roundGamesRaw = await db
    .select()
    .from(games)
    .where(inArray(games.matchId, matchIds));
  const roundGames = [...roundGamesRaw].sort(
    (a, b) =>
      (matchOrder.get(a.matchId) ?? 0) - (matchOrder.get(b.matchId) ?? 0)
  );

  const playerRows = await db
    .select()
    .from(players)
    .where(eq(players.tournamentId, tournamentId));
  const playerMap = new Map(playerRows.map((p) => [p.id, p]));

  const expiresAtMs =
    Date.now() + tournament.roundWindowHours * 60 * 60 * 1000;
  let createdChallenges = 0;
  let skippedAlreadyCreated = 0;
  let rateLimited = false;

  for (const game of roundGames) {
    if (game.lichessGameId && game.status !== "a_creer") {
      skippedAlreadyCreated += 1;
      continue;
    }

    const white = playerMap.get(game.whitePlayerId);
    const black = playerMap.get(game.blackPlayerId);
    if (!white || !black) continue;

    try {
      const challenge = await createOpenChallenge({
        whiteUsername: white.lichessUsernameDisplay,
        blackUsername: black.lichessUsernameDisplay,
        clockLimitSeconds: tournament.clockLimitSeconds,
        clockIncrementSeconds: tournament.clockIncrementSeconds,
        rated: tournament.rated,
        expiresAtMs,
        name: `Phase des poules - Match n°${targetRound}`,
      });

      await db
        .update(games)
        .set({
          lichessGameId: challenge.id,
          lichessUrl: challenge.url,
          lichessStatus: "created",
          status: "creee",
          expiresAt: new Date(expiresAtMs),
          updatedAt: new Date(),
        })
        .where(eq(games.id, game.id));

      createdChallenges += 1;
    } catch (err) {
      if (err instanceof LichessRateLimitError) {
        rateLimited = true;
        break;
      }
      throw err;
    }
  }

  if (targetRound > tournament.currentGroupRound) {
    await db
      .update(tournaments)
      .set({ currentGroupRound: targetRound, updatedAt: new Date() })
      .where(eq(tournaments.id, tournamentId));
  }

  await clearTempoRows(tournamentId);

  return { round: targetRound, createdChallenges, skippedAlreadyCreated, rateLimited };
}

/**
 * Crée (ou réutilise si une ligne `a_creer` existe après reprise) la partie
 * Lichess suivante d'un match de phase finale.
 */
async function createKnockoutGameChallenge(params: {
  tournament: typeof tournaments.$inferSelect;
  match: typeof matches.$inferSelect;
  gameNumber: number;
  isArmageddon: boolean;
  playerMap: Map<string, { id: string; lichessUsernameDisplay: string }>;
  existingGame?: typeof games.$inferSelect | null;
}): Promise<boolean> {
  const { tournament, match, gameNumber, isArmageddon, playerMap, existingGame } =
    params;
  if (!match.playerAId || !match.playerBId) return false;

  const db = requireDb();

  // Lorsqu'on réutilise une ligne `a_creer` (ex: après expiration et reprise),
  // on conserve ses couleurs déjà tirées (essentiel pour l'équité de l'Armageddon).
  const colors = existingGame
    ? {
        whitePlayerId: existingGame.whitePlayerId,
        blackPlayerId: existingGame.blackPlayerId,
      }
    : isArmageddon
      ? drawArmageddonColors(match.playerAId, match.playerBId)
      : getSeriesGameColors(match.playerAId, match.playerBId, gameNumber);

  const white = playerMap.get(colors.whitePlayerId);
  const black = playerMap.get(colors.blackPlayerId);
  if (!white || !black) return false;

  const clockLimitSeconds = isArmageddon
    ? tournament.armageddonLimitSeconds
    : tournament.clockLimitSeconds;
  const clockIncrementSeconds = isArmageddon
    ? tournament.armageddonIncrementSeconds
    : tournament.clockIncrementSeconds;

  const expiresAtMs =
    Date.now() + tournament.roundWindowHours * 60 * 60 * 1000;
  const phaseLabel = PHASE_LABELS[match.phase] ?? match.phase;
  const gameLabel = isArmageddon ? "Armageddon" : `Partie ${gameNumber}`;

  const challenge = await createOpenChallenge({
    whiteUsername: white.lichessUsernameDisplay,
    blackUsername: black.lichessUsernameDisplay,
    clockLimitSeconds,
    clockIncrementSeconds,
    rated: tournament.rated,
    expiresAtMs,
    name: `${phaseLabel} - ${gameLabel}`,
  });

  if (existingGame) {
    await db
      .update(games)
      .set({
        lichessGameId: challenge.id,
        lichessUrl: challenge.url,
        lichessStatus: "created",
        status: "creee",
        expiresAt: new Date(expiresAtMs),
        updatedAt: new Date(),
      })
      .where(and(eq(games.id, existingGame.id), eq(games.status, "a_creer")));
    return true;
  }

  await db.insert(games).values({
    matchId: match.id,
    gameNumber,
    isArmageddon,
    whitePlayerId: colors.whitePlayerId,
    blackPlayerId: colors.blackPlayerId,
    lichessGameId: challenge.id,
    lichessUrl: challenge.url,
    lichessStatus: "created",
    status: "creee",
    expiresAt: new Date(expiresAtMs),
  });

  return true;
}

/**
 * Génère l'arbre de phase finale à partir des classements de poules
 * (incluant les meilleurs 3e si nécessaire) et crée la 1re partie de
 * chaque confrontation du premier tour.
 */
export async function startKnockoutPhase(tournamentId: string): Promise<{
  bracketSize: number;
  bestThirdsCount: number;
  createdMatches: number;
  createdChallenges: number;
  rateLimited: boolean;
}> {
  // Verrou atomique : empêche deux synchronisations concurrentes (ou un clic
  // administrateur simultané) de générer deux fois l'arbre final.
  const lockKey = getKnockoutLockKey(tournamentId);
  const acquired = await tryAcquireDbLock(
    lockKey,
    KNOCKOUT_LOCK_DURATION_MS
  );
  if (!acquired) {
    throw new Error(
      "La génération de l'arbre final est déjà en cours. Réessayez dans quelques secondes."
    );
  }
  try {
    return await generateKnockoutPhase(tournamentId);
  } finally {
    await releaseDbLock(lockKey).catch(() => {
      // Best effort : le verrou expirera de toute façon.
    });
  }
}

async function generateKnockoutPhase(tournamentId: string): Promise<{
  bracketSize: number;
  bestThirdsCount: number;
  createdMatches: number;
  createdChallenges: number;
  rateLimited: boolean;
}> {
  const db = requireDb();
  const overview = await loadTournamentOverview(tournamentId);
  if (!overview) {
    throw new Error("Tournoi introuvable.");
  }
  if (overview.tournament.status !== "poules") {
    throw new Error(
      "La phase finale ne peut être lancée qu'à l'issue de la phase de poules."
    );
  }
  if (overview.isPaused) {
    throw new Error(
      "Le tournoi est en pause. Reprenez-le avant de lancer la phase finale."
    );
  }
  if (overview.knockoutMatches.length > 0) {
    throw new Error("L'arbre final a déjà été généré pour ce tournoi.");
  }
  if (!overview.allGroupMatchesFinished) {
    throw new Error(
      "Tous les matchs de la phase de poules doivent être terminés avant de lancer la phase finale."
    );
  }

  const { qualifiers, targetBracketSize, bestThirdsCount } = selectQualifiers(
    overview.groups,
    overview.tournament.qualifiersPerGroup
  );

  const tree = buildBracketTree(qualifiers);
  const tempToDbId = new Map<string, string>();
  const insertedByPhase: Array<typeof matches.$inferSelect> = [];

  // Insertion en ordre inverse (finale -> premier tour) pour disposer des nextMatchId.
  const orderedForInsert = [...tree].reverse();
  for (const node of orderedForInsert) {
    const nextMatchId = node.nextTempId
      ? tempToDbId.get(node.nextTempId) ?? null
      : null;

    const [created] = await db
      .insert(matches)
      .values({
        tournamentId,
        phase: node.phase,
        groupId: null,
        round: node.round,
        bracketSlot: node.bracketSlot,
        playerAId: node.playerA?.playerId ?? null,
        playerBId: node.playerB?.playerId ?? null,
        status: "a_jouer",
        nextMatchId,
        nextMatchSlot: node.nextMatchSlot,
      })
      .returning();

    tempToDbId.set(node.tempId, created!.id);
    insertedByPhase.push(created!);
  }

  await db
    .update(tournaments)
    .set({ status: "phase_finale", updatedAt: new Date() })
    .where(eq(tournaments.id, tournamentId));

  let createdChallenges = 0;
  let rateLimited = false;

  const firstRoundMatches = insertedByPhase.filter(
    (m) => m.playerAId && m.playerBId
  );

  for (const match of firstRoundMatches) {
    try {
      const ok = await createKnockoutGameChallenge({
        tournament: overview.tournament,
        match,
        gameNumber: 1,
        isArmageddon: false,
        playerMap: overview.playerMap,
      });
      if (ok) createdChallenges += 1;
    } catch (err) {
      if (err instanceof LichessRateLimitError) {
        rateLimited = true;
        break;
      }
      throw err;
    }
  }

  await clearTempoRows(tournamentId);

  await db.insert(auditLogs).values({
    tournamentId,
    action: "start_knockout",
    entityType: "tournament",
    entityId: tournamentId,
    reason: null,
    details: {
      bracketSize: targetBracketSize,
      bestThirdsCount,
      createdMatches: insertedByPhase.length,
    },
  });

  return {
    bracketSize: targetBracketSize,
    bestThirdsCount,
    createdMatches: insertedByPhase.length,
    createdChallenges,
    rateLimited,
  };
}

/**
 * Charge l'état résumé des matchs et parties d'un tournoi pour le calcul du tempo.
 */
async function loadTempoMatches(tournamentId: string): Promise<TempoMatchInput[]> {
  const db = requireDb();
  const matchRows = await db
    .select()
    .from(matches)
    .where(eq(matches.tournamentId, tournamentId));
  const matchIds = matchRows.map((m) => m.id);
  const gameRows =
    matchIds.length > 0
      ? await db.select().from(games).where(inArray(games.matchId, matchIds))
      : [];

  const gamesByMatch = new Map<string, TempoMatchInput["games"]>();
  for (const g of gameRows) {
    const list = gamesByMatch.get(g.matchId) ?? [];
    list.push({
      gameNumber: g.gameNumber,
      isArmageddon: g.isArmageddon,
      whitePlayerId: g.whitePlayerId,
      blackPlayerId: g.blackPlayerId,
      status: g.status,
      result: g.result,
    });
    gamesByMatch.set(g.matchId, list);
  }

  return matchRows.map((m) => ({
    id: m.id,
    phase: m.phase,
    round: m.round,
    status: m.status,
    playerAId: m.playerAId,
    playerBId: m.playerBId,
    games: gamesByMatch.get(m.id) ?? [],
  }));
}

/**
 * Détermine si une pause de repos est en cours pour le tournoi et la démarre
 * le cas échéant (stockée en base dans `sync_state`, clé `tempo:<id>:<signature>`).
 * - aucune pause applicable : nettoie les clés de temporésiduelles
 * - pause nouvelle : enregistre l'échéance et bloque la progression
 * - pause en cours : bloque la progression
 * - pause écoulée : laisse la progression se faire (sans redémarrer de pause)
 */
async function evaluateTempoGate(
  tournamentId: string,
  now: Date = new Date()
): Promise<{ blocked: boolean; plan: TempoPlan | null }> {
  const db = requireDb();
  const prefix = getTempoPrefix(tournamentId);

  const [[tournament], tempoRows] = await Promise.all([
    db
      .select({
        status: tournaments.status,
        currentGroupRound: tournaments.currentGroupRound,
      })
      .from(tournaments)
      .where(eq(tournaments.id, tournamentId))
      .limit(1),
    db
      .select()
      .from(syncStates)
      .where(like(syncStates.key, `${prefix}%`)),
  ]);

  if (!tournament) return { blocked: false, plan: null };

  const plan = computeTempoPlan({
    tournamentStatus: tournament.status,
    currentGroupRound: tournament.currentGroupRound,
    matches: await loadTempoMatches(tournamentId),
  });

  if (!plan) {
    if (tempoRows.length > 0) {
      await db
        .delete(syncStates)
        .where(inArray(syncStates.key, tempoRows.map((r) => r.key)));
    }
    return { blocked: false, plan: null };
  }

  const targetKey = getTempoKey(tournamentId, plan.signature);
  const staleKeys = tempoRows
    .filter((r) => r.key !== targetKey)
    .map((r) => r.key);
  if (staleKeys.length > 0) {
    await db.delete(syncStates).where(inArray(syncStates.key, staleKeys));
  }

  const existing = tempoRows.find((r) => r.key === targetKey);
  if (!existing) {
    const deadline = new Date(now.getTime() + plan.durationMs);
    await db.insert(syncStates).values({
      key: targetKey,
      lockedUntil: deadline,
      updatedAt: now,
    });
    return { blocked: true, plan };
  }

  if (existing.lockedUntil && existing.lockedUntil.getTime() > now.getTime()) {
    return { blocked: true, plan };
  }

  return { blocked: false, plan };
}

/**
 * Clôture les séries de phase finale terminee : annule les parties ouvertes
 * restantes (arrêt anticipé), promeut les vainqueurs et clôt le tournoi
 * après la finale. Ne crée aucun nouveau défi (voir createKnockoutChallenges).
 */
async function finalizeKnockoutMatches(tournamentId: string): Promise<{
  completedMatches: number;
}> {
  const db = requireDb();

  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);

  if (!tournament || tournament.status !== "phase_finale") {
    return { completedMatches: 0 };
  }

  const allMatches = await db
    .select()
    .from(matches)
    .where(eq(matches.tournamentId, tournamentId));

  const knockoutMatches = allMatches.filter((m) => m.phase !== "poule");
  const matchMap = new Map(knockoutMatches.map((m) => [m.id, m]));

  const kIds = knockoutMatches.map((m) => m.id);
  const allGames =
    kIds.length > 0
      ? await db
          .select()
          .from(games)
          .where(inArray(games.matchId, kIds))
          .orderBy(asc(games.gameNumber))
      : [];

  const phaseOrder: Record<string, number> = {
    seizieme: 1,
    huitieme: 2,
    quart: 3,
    demi: 4,
    finale: 5,
    armageddon: 6,
  };
  const orderedKnockout = [...knockoutMatches].sort(
    (a, b) => (phaseOrder[a.phase] ?? 99) - (phaseOrder[b.phase] ?? 99)
  );

  let completedMatches = 0;

  for (const match of orderedKnockout) {
    if (match.status === "termine" || match.status === "annule") continue;
    if (!match.playerAId || !match.playerBId) continue;

    const matchGames = allGames.filter((g) => g.matchId === match.id);
    const evaluation = evaluateSeries(
      matchGames,
      match.playerAId,
      match.playerBId
    );

    if (!evaluation.isComplete || !evaluation.winnerId) continue;

    // Annule toute partie ouverte ou en attente de création résiduelle (arrêt anticipé).
    for (const g of matchGames) {
      if (g.status === "creee" && g.lichessGameId) {
        try {
          await cancelChallenge(g.lichessGameId);
        } catch {
          // Best effort : ne bloque pas la clôture de la série.
        }
        await db
          .update(games)
          .set({ status: "annulee", updatedAt: new Date() })
          .where(eq(games.id, g.id));
      } else if (g.status === "a_creer") {
        await db
          .update(games)
          .set({ status: "annulee", updatedAt: new Date() })
          .where(eq(games.id, g.id));
      }
    }

    await db
      .update(matches)
      .set({
        status: "termine",
        winnerId: evaluation.winnerId,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, match.id));

    completedMatches += 1;

    if (match.nextMatchId && match.nextMatchSlot) {
      const nextUpdate =
        match.nextMatchSlot === "a"
          ? { playerAId: evaluation.winnerId, updatedAt: new Date() }
          : { playerBId: evaluation.winnerId, updatedAt: new Date() };

      await db
        .update(matches)
        .set(nextUpdate)
        .where(eq(matches.id, match.nextMatchId));

      const nextMatch = matchMap.get(match.nextMatchId);
      if (nextMatch) {
        if (match.nextMatchSlot === "a") {
          nextMatch.playerAId = evaluation.winnerId;
        } else {
          nextMatch.playerBId = evaluation.winnerId;
        }
      }
    } else if (match.phase === "finale") {
      await db
        .update(tournaments)
        .set({ status: "termine", updatedAt: new Date() })
        .where(eq(tournaments.id, tournamentId));
    }
  }

  return { completedMatches };
}

/**
 * Crée les défis Lichess manquants des séries de phase finale (partie 2, 3
 * ou Armageddon). Quand `blocked` est vrai (pause de repos active), seuls
 * les Armageddon sont créés : ils ne prennent jamais de pause.
 */
async function createKnockoutChallenges(
  tournamentId: string,
  options?: { blocked?: boolean }
): Promise<{ createdChallenges: number; rateLimited: boolean }> {
  const db = requireDb();
  const blocked = options?.blocked ?? false;

  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);

  if (!tournament || tournament.status !== "phase_finale") {
    return { createdChallenges: 0, rateLimited: false };
  }

  const [allMatches, playerRows] = await Promise.all([
    db
      .select()
      .from(matches)
      .where(eq(matches.tournamentId, tournamentId)),
    db
      .select()
      .from(players)
      .where(eq(players.tournamentId, tournamentId)),
  ]);

  const knockoutMatches = allMatches.filter((m) => m.phase !== "poule");
  const playerMap = new Map(playerRows.map((p) => [p.id, p]));

  const kIds = knockoutMatches.map((m) => m.id);
  const allGames =
    kIds.length > 0
      ? await db
          .select()
          .from(games)
          .where(inArray(games.matchId, kIds))
          .orderBy(asc(games.gameNumber))
      : [];

  const phaseOrder: Record<string, number> = {
    seizieme: 1,
    huitieme: 2,
    quart: 3,
    demi: 4,
    finale: 5,
    armageddon: 6,
  };
  const orderedKnockout = [...knockoutMatches].sort(
    (a, b) => (phaseOrder[a.phase] ?? 99) - (phaseOrder[b.phase] ?? 99)
  );

  let createdChallenges = 0;
  let rateLimited = false;

  for (const match of orderedKnockout) {
    if (match.status === "termine" || match.status === "annule") continue;
    if (!match.playerAId || !match.playerBId) continue;

    const matchGames = allGames.filter((g) => g.matchId === match.id);
    const evaluation = evaluateSeries(
      matchGames,
      match.playerAId,
      match.playerBId
    );

    if (evaluation.isComplete) continue;

    if (
      evaluation.nextAction !== "create_game_1" &&
      evaluation.nextAction !== "create_game_2" &&
      evaluation.nextAction !== "create_game_3" &&
      evaluation.nextAction !== "create_armageddon"
    ) {
      continue;
    }

    const nextGameNumber =
      evaluation.nextAction === "create_game_1"
        ? 1
        : evaluation.nextAction === "create_game_2"
          ? 2
          : evaluation.nextAction === "create_game_3"
            ? 3
            : 4;
    const isArmageddon = evaluation.nextAction === "create_armageddon";

    // Pause de repos active : on ne crée pas les parties régulières.
    // L'Armageddon n'attend jamais.
    if (blocked && !isArmageddon) continue;
    if (rateLimited) continue;

    // Evite tout doublon tout en réutilisant une ligne `a_creer` (ex: après reprise
    // d'un tournoi dont le défi précédent avait expiré).
    const existingSlot = resolveKnockoutGameSlot(matchGames, nextGameNumber);
    if (existingSlot === undefined) continue;

    try {
      const ok = await createKnockoutGameChallenge({
        tournament,
        match,
        gameNumber: nextGameNumber,
        isArmageddon,
        playerMap,
        existingGame: existingSlot,
      });
      if (ok) createdChallenges += 1;
    } catch (err) {
      if (err instanceof LichessRateLimitError) {
        rateLimited = true;
      } else {
        throw err;
      }
    }
  }

  return { createdChallenges, rateLimited };
}

/**
 * Vérifie la présence sur Lichess pour toutes les parties créées (`creee`)
 * non encore démarrées :
 * - si un joueur est en ligne et son adversaire hors ligne, démarre (ou conserve)
 *   un délai de 1 minute en base (`sync_state`, clé `noshow:<gameId>:<side>`).
 * - si la minute est écoulée avec le même joueur toujours absent, le
 *   déclare forfait automatiquement et libère aussitôt la suite du tournoi.
 * - si les deux joueurs sont en ligne ou tous deux hors ligne, efface le délai.
 */
async function processNoShowForfeits(
  tournamentId: string,
  matchById: Map<string, typeof matches.$inferSelect>
): Promise<{
  forfeitedGames: number;
  completedMatches: number;
  forfeitedSummaries: ForfeitedGameSummary[];
  rateLimited: boolean;
}> {
  const db = requireDb();
  const matchIds = Array.from(matchById.keys());
  if (matchIds.length === 0) {
    return {
      forfeitedGames: 0,
      completedMatches: 0,
      forfeitedSummaries: [],
      rateLimited: false,
    };
  }

  const allTournamentGames = await db
    .select()
    .from(games)
    .where(inArray(games.matchId, matchIds));

  const createdGames = allTournamentGames.filter((g) => g.status === "creee");
  const allNoShowKeys = allTournamentGames.flatMap((g) =>
    getNoShowKeysForGame(g.id)
  );
  const existingRows =
    allNoShowKeys.length > 0
      ? await db
          .select()
          .from(syncStates)
          .where(inArray(syncStates.key, allNoShowKeys))
      : [];

  // Nettoyage des compteurs résiduels pour les parties qui ne sont plus `creee`.
  const createdGameIds = new Set(createdGames.map((g) => g.id));
  const staleKeys = existingRows
    .filter((row) => {
      const parsed = parseNoShowKey(row.key);
      return parsed !== null && !createdGameIds.has(parsed.gameId);
    })
    .map((row) => row.key);

  if (staleKeys.length > 0) {
    await db.delete(syncStates).where(inArray(syncStates.key, staleKeys));
  }

  if (createdGames.length === 0) {
    return {
      forfeitedGames: 0,
      completedMatches: 0,
      forfeitedSummaries: [],
      rateLimited: false,
    };
  }

  const playerRows = await db
    .select()
    .from(players)
    .where(eq(players.tournamentId, tournamentId));
  const playerMap = new Map(playerRows.map((p) => [p.id, p]));

  const usernamesToCheck: string[] = [];
  for (const game of createdGames) {
    const w = playerMap.get(game.whitePlayerId);
    const b = playerMap.get(game.blackPlayerId);
    if (w) usernamesToCheck.push(w.lichessUsername);
    if (b) usernamesToCheck.push(b.lichessUsername);
  }

  let statusMap;
  try {
    statusMap = await fetchUsersStatus(usernamesToCheck);
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      return {
        forfeitedGames: 0,
        completedMatches: 0,
        forfeitedSummaries: [],
        rateLimited: true,
      };
    }
    // Ne bloque pas la synchronisation principale si la vérif de présence échoue.
    return {
      forfeitedGames: 0,
      completedMatches: 0,
      forfeitedSummaries: [],
      rateLimited: false,
    };
  }

  const timerByGame = new Map<
    string,
    { key: string; absentSide: "white" | "black"; deadlineMs: number | null }
  >();
  for (const row of existingRows) {
    const parsed = parseNoShowKey(row.key);
    if (!parsed || !createdGameIds.has(parsed.gameId)) continue;
    timerByGame.set(parsed.gameId, {
      key: row.key,
      absentSide: parsed.absentSide,
      deadlineMs: row.lockedUntil ? row.lockedUntil.getTime() : null,
    });
  }

  const now = new Date();
  const nowMs = now.getTime();
  let forfeitedGames = 0;
  let completedMatches = 0;
  const forfeitedSummaries: ForfeitedGameSummary[] = [];

  for (const game of createdGames) {
    const white = playerMap.get(game.whitePlayerId);
    const black = playerMap.get(game.blackPlayerId);
    if (!white || !black) continue;

    const whiteOnline = Boolean(
      statusMap.get(white.lichessUsername.toLowerCase())?.online
    );
    const blackOnline = Boolean(
      statusMap.get(black.lichessUsername.toLowerCase())?.online
    );

    const existing = timerByGame.get(game.id) ?? null;
    const decision = evaluateNoShow({
      whiteOnline,
      blackOnline,
      existingAbsentSide: existing?.absentSide ?? null,
      existingDeadlineMs: existing?.deadlineMs ?? null,
      nowMs,
    });

    const gameKeys = getNoShowKeysForGame(game.id);

    if (decision.action === "clear") {
      if (existing) {
        await db.delete(syncStates).where(inArray(syncStates.key, gameKeys));
      }
      continue;
    }

    if (decision.action === "keep") {
      continue;
    }

    if (decision.action === "start") {
      const targetKey = getNoShowKey(game.id, decision.absentSide);
      const otherKey = getNoShowKey(
        game.id,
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
          .set({
            lastSyncedAt: now,
            lockedUntil: deadline,
            updatedAt: now,
          })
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

    // decision.action === "forfeit"
    if (game.lichessGameId) {
      try {
        await cancelChallenge(game.lichessGameId);
      } catch {
        // Best effort : ne bloque pas le forfait si le défi est déjà fermé.
      }
    }

    await db
      .update(games)
      .set({
        status: "terminee",
        result: decision.winnerSide,
        lichessStatus: "forfeit",
        updatedAt: now,
      })
      .where(eq(games.id, game.id));
    forfeitedGames += 1;

    await db.delete(syncStates).where(inArray(syncStates.key, gameKeys));

    const parentMatch = matchById.get(game.matchId);
    const absentPlayer = decision.absentSide === "white" ? white : black;
    const presentPlayer = decision.winnerSide === "white" ? white : black;

    if (parentMatch && parentMatch.phase === "poule") {
      await db
        .update(matches)
        .set({
          status: "termine",
          winnerId: presentPlayer.id,
          updatedAt: now,
        })
        .where(eq(matches.id, parentMatch.id));
      parentMatch.status = "termine";
      parentMatch.winnerId = presentPlayer.id;
      completedMatches += 1;
    }

    await db.insert(auditLogs).values({
      tournamentId,
      action: "auto_forfeit",
      entityType: "game",
      entityId: game.id,
      reason: `Forfait automatique : @${absentPlayer.lichessUsernameDisplay} hors ligne pendant 1 minute alors que @${presentPlayer.lichessUsernameDisplay} était en ligne.`,
      details: {
        matchId: game.matchId,
        phase: parentMatch?.phase ?? null,
        gameNumber: game.gameNumber,
        absentSide: decision.absentSide,
        winnerSide: decision.winnerSide,
        absentUsername: absentPlayer.lichessUsernameDisplay,
        presentUsername: presentPlayer.lichessUsernameDisplay,
        waitedMinutes: 1,
      },
    });

    const matchLabel =
      parentMatch?.phase === "poule"
        ? `Phase des poules — Match n°${parentMatch.round}`
        : parentMatch
          ? `${PHASE_LABELS[parentMatch.phase] ?? parentMatch.phase} — ${
              game.isArmageddon ? "Armageddon" : `Partie ${game.gameNumber}`
            }`
          : `Partie ${game.gameNumber}`;

    forfeitedSummaries.push({
      gameId: game.id,
      matchId: game.matchId,
      matchLabel,
      winnerId: presentPlayer.id,
      winnerName: presentPlayer.displayName,
      winnerUsername: presentPlayer.lichessUsernameDisplay,
      loserId: absentPlayer.id,
      loserName: absentPlayer.displayName,
      loserUsername: absentPlayer.lichessUsernameDisplay,
      updatedAtIso: now.toISOString(),
    });
  }

  return {
    forfeitedGames,
    completedMatches,
    forfeitedSummaries,
    rateLimited: false,
  };
}

/**
 * Synchronise toutes les parties actives d'un tournoi avec Lichess.
 * Idempotente et protégée par un verrou en base de données (min 15 s).
 */
export async function syncTournament(
  tournamentId: string,
  options?: { force?: boolean; resetExpiredAfterCheck?: boolean }
): Promise<SyncResult> {
  const db = requireDb();
  const lockKey = `tournament:${tournamentId}`;
  const force = options?.force ?? false;
  const resetExpiredAfterCheck = options?.resetExpiredAfterCheck ?? false;

  const lock = await acquireSyncLock(lockKey, force);
  if (!lock.acquired) {
    return {
      synced: false,
      reason: lock.reason,
      checkedGames: 0,
      updatedGames: 0,
      createdChallenges: 0,
      completedMatches: 0,
      rateLimited: false,
    };
  }

  let checkedGames = 0;
  let updatedGames = 0;
  let createdChallenges = 0;
  let completedMatches = 0;
  let resetExpiredGames = 0;
  let forfeitedGames: ForfeitedGameSummary[] = [];
  let rateLimited = false;

  try {
    const [tournament] = await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, tournamentId))
      .limit(1);

    if (!tournament) {
      return {
        synced: false,
        reason: "Tournoi introuvable.",
        checkedGames: 0,
        updatedGames: 0,
        createdChallenges: 0,
        completedMatches: 0,
        rateLimited: false,
      };
    }

    const paused = await isTournamentPaused(tournamentId);

    // Lancement automatique si tous les joueurs prévus sont inscrits ET que
    // l'heure de début planifiée (si définie) est atteinte (sauf si en pause).
    if (tournament.status === "inscriptions") {
      if (paused) {
        await releaseSyncLock(lockKey);
        return {
          synced: true,
          paused: true,
          reason: "Tournoi en pause.",
          checkedGames: 0,
          updatedGames: 0,
          createdChallenges: 0,
          completedMatches: 0,
          rateLimited: false,
        };
      }

      const startReached =
        !tournament.startsAt || tournament.startsAt.getTime() <= Date.now();

      if (startReached) {
        const registeredPlayers = await db
          .select({ id: players.id })
          .from(players)
          .where(eq(players.tournamentId, tournamentId));

        if (registeredPlayers.length >= tournament.playerCount) {
          const started = await drawTournamentGroups(tournamentId, {
            allowIncomplete: false,
          });
          createdChallenges += started.createdChallenges;
          if (started.rateLimited) rateLimited = true;
        }
      }

      await releaseSyncLock(
        lockKey,
        rateLimited ? { rateLimitedSeconds: 60 } : undefined
      );
      return {
        synced: true,
        checkedGames: 0,
        updatedGames: 0,
        createdChallenges,
        completedMatches: 0,
        rateLimited,
      };
    }

    const tournamentMatches = await db
      .select()
      .from(matches)
      .where(eq(matches.tournamentId, tournamentId));
    const matchById = new Map(tournamentMatches.map((m) => [m.id, m]));
    const matchIds = tournamentMatches.map((m) => m.id);

    const activeGames =
      matchIds.length > 0
        ? await db
            .select()
            .from(games)
            .where(
              and(
                inArray(games.matchId, matchIds),
                inArray(games.status, ["creee", "en_cours"])
              )
            )
        : [];

    const gameIdsToQuery = activeGames
      .map((g) => g.lichessGameId)
      .filter((id): id is string => Boolean(id));

    checkedGames = gameIdsToQuery.length;

    if (gameIdsToQuery.length > 0) {
      const exported = await exportGamesByIds(gameIdsToQuery);

      for (const game of activeGames) {
        if (!game.lichessGameId) continue;
        const remote = exported.get(game.lichessGameId);
        const parentMatch = matchById.get(game.matchId);
        if (!parentMatch) continue;

        if (!remote) {
          // L'export groupé peut ne pas encore inclure une partie tout juste
          // rejointe (délai anti-triche Lichess) : on vérifie le statut du défi.
          if (game.status === "creee" && !rateLimited) {
            let liveDetected = false;
            let liveLichessStatus = "accepted";

            try {
              const challengeInfo = await fetchChallengeStatus(
                game.lichessGameId
              );
              if (challengeInfo?.status === "accepted") {
                liveDetected = true;
                liveLichessStatus = "accepted";
              } else if (challengeInfo === null) {
                const single = await exportGame(game.lichessGameId);
                if (single) {
                  if (isLichessGameFinished(single.status)) {
                    exported.set(game.lichessGameId, single);
                    // Traité dans la suite immédiate ci-dessous via remoteFallback.
                  } else {
                    liveDetected = true;
                    liveLichessStatus = single.status;
                  }
                }
              }
            } catch (err) {
              if (err instanceof LichessRateLimitError) {
                rateLimited = true;
              }
            }

            if (liveDetected) {
              await db
                .update(games)
                .set({
                  status: "en_cours",
                  lichessStatus: liveLichessStatus,
                  updatedAt: new Date(),
                })
                .where(eq(games.id, game.id));
              updatedGames += 1;

              if (parentMatch.status === "a_jouer") {
                await db
                  .update(matches)
                  .set({ status: "en_cours", updatedAt: new Date() })
                  .where(eq(matches.id, parentMatch.id));
                parentMatch.status = "en_cours";
              }
              continue;
            }
          }

          const fallbackRemote = exported.get(game.lichessGameId);
          if (!fallbackRemote) {
            // Si la date d'expiration est dépassée sans démarrage, marquer comme expirée.
            if (
              game.status === "creee" &&
              game.expiresAt &&
              game.expiresAt.getTime() < Date.now()
            ) {
              await db
                .update(games)
                .set({ status: "expiree", updatedAt: new Date() })
                .where(eq(games.id, game.id));
              updatedGames += 1;
            }
            continue;
          }
        }

        const effectiveRemote = remote ?? exported.get(game.lichessGameId);
        if (!effectiveRemote) continue;

        if (!isLichessGameFinished(effectiveRemote.status)) {
          // Dès qu'une partie apparaît dans l'export Lichess (status "created"
          // ou "started"), les deux joueurs ont rejoint la table : match en cours.
          const nextStatus =
            effectiveRemote.status === "started" ||
            effectiveRemote.status === "created"
              ? "en_cours"
              : "creee";

          if (
            game.status !== nextStatus ||
            game.lichessStatus !== effectiveRemote.status
          ) {
            await db
              .update(games)
              .set({
                status: nextStatus,
                lichessStatus: effectiveRemote.status,
                updatedAt: new Date(),
              })
              .where(eq(games.id, game.id));
            updatedGames += 1;
          }

          if (nextStatus === "en_cours" && parentMatch.status === "a_jouer") {
            await db
              .update(matches)
              .set({ status: "en_cours", updatedAt: new Date() })
              .where(eq(matches.id, parentMatch.id));
            parentMatch.status = "en_cours";
          }
          continue;
        }

        const result = normalizeLichessResult(effectiveRemote);
        if (!result) continue;

        await db
          .update(games)
          .set({
            status: "terminee",
            lichessStatus: effectiveRemote.status,
            result,
            updatedAt: new Date(),
          })
          .where(eq(games.id, game.id));
        updatedGames += 1;

        if (parentMatch.phase === "poule") {
          const winnerId =
            result === "white"
              ? game.whitePlayerId
              : result === "black"
                ? game.blackPlayerId
                : null;
          await db
            .update(matches)
            .set({
              status: "termine",
              winnerId,
              updatedAt: new Date(),
            })
            .where(eq(matches.id, parentMatch.id));
          parentMatch.status = "termine";
          completedMatches += 1;
        }
      }
    }

    // Si le tournoi est en pause, on enregistre bien les résultats des parties
    // déjà commencées ci-dessus, mais on bloque toute création de nouveaux défis
    // et tout passage au tour / à la phase suivante.
    if (paused) {
      await releaseSyncLock(
        lockKey,
        rateLimited ? { rateLimitedSeconds: 60 } : undefined
      );
      return {
        synced: true,
        paused: true,
        reason: "Tournoi en pause.",
        checkedGames,
        updatedGames,
        createdChallenges: 0,
        completedMatches,
        rateLimited,
      };
    }

    // À la reprise, si des parties encore marquées `creee` viennent tout juste
    // d'être détectées comme expirées lors de la vérification Lichess, on les
    // remet aussitôt en `a_creer` pour recréer leurs liens dans ce même cycle.
    if (resetExpiredAfterCheck) {
      resetExpiredGames = await resetExpiredGamesForTournament(
        tournamentId,
        new Date()
      );
    }

    // Détection d'absence (1 min) : si un joueur est hors ligne alors que son
    // adversaire est en ligne sur Lichess, il est déclaré forfait afin de ne
    // pas bloquer l'ensemble du tournoi.
    if (
      !rateLimited &&
      (tournament.status === "poules" || tournament.status === "phase_finale")
    ) {
      const noShowResult = await processNoShowForfeits(tournamentId, matchById);
      updatedGames += noShowResult.forfeitedGames;
      completedMatches += noShowResult.completedMatches;
      forfeitedGames = noShowResult.forfeitedSummaries;
      if (noShowResult.rateLimited) rateLimited = true;
    }

    // Progression automatique en poules (vagues simultanées toutes poules confondues) :
    // - lance tous les matchs n°1 si le tirage vient d'être fait
    // - complète les défis manquants du tour courant (ex. après un 429)
    // - respecte le tempo : 2 min 30 entre deux journées, 5 min avant la phase finale
    // - lance automatiquement la phase finale dès le dernier match de poule terminé
    //   (sauf égalité non départagée à la limite de qualification).
    if (tournament.status === "poules") {
      if (tournament.currentGroupRound === 0) {
        const opened = await openGroupRound(tournamentId, 1);
        createdChallenges += opened.createdChallenges;
        if (opened.rateLimited) rateLimited = true;
      } else {
        const groupMatches = tournamentMatches.filter((m) => m.phase === "poule");
        const maxRound = groupMatches.reduce((m, r) => Math.max(m, r.round), 0);
        const currentRoundMatches = groupMatches.filter(
          (m) => m.round === tournament.currentGroupRound
        );
        const currentRoundIds = new Set(currentRoundMatches.map((m) => m.id));
        const missingChallengeGames =
          currentRoundIds.size > 0
            ? await db
                .select({ id: games.id })
                .from(games)
                .where(
                  and(
                    inArray(games.matchId, Array.from(currentRoundIds)),
                    eq(games.status, "a_creer")
                  )
                )
                .limit(1)
            : [];

        if (missingChallengeGames.length > 0 && !rateLimited) {
          const retried = await openGroupRound(
            tournamentId,
            tournament.currentGroupRound
          );
          createdChallenges += retried.createdChallenges;
          if (retried.rateLimited) rateLimited = true;
        }

        const currentRoundDone =
          currentRoundMatches.length > 0 &&
          currentRoundMatches.every(
            (m) => m.status === "termine" || m.status === "annule"
          );

        if (currentRoundDone && tournament.currentGroupRound < maxRound && !rateLimited) {
          const gate = await evaluateTempoGate(tournamentId);
          if (!gate.blocked) {
            const opened = await openGroupRound(
              tournamentId,
              tournament.currentGroupRound + 1
            );
            createdChallenges += opened.createdChallenges;
            if (opened.rateLimited) rateLimited = true;
          }
        } else if (
          currentRoundDone &&
          tournament.currentGroupRound >= maxRound &&
          maxRound > 0 &&
          !rateLimited
        ) {
          const allGroupDone = groupMatches.every(
            (m) => m.status === "termine" || m.status === "annule"
          );
          const hasKnockout = tournamentMatches.some((m) => m.phase !== "poule");
          if (allGroupDone && !hasKnockout) {
            const overview = await loadTournamentOverview(tournamentId);
            if (overview && overview.groups.length > 0) {
              const plan = computeBracketPlan(
                overview.players.length,
                overview.groups.length,
                overview.tournament.qualifiersPerGroup
              );
              const blockedByTie = hasBlockingQualificationTie(
                overview.groups.map((g) => g.standings),
                overview.tournament.qualifiersPerGroup,
                plan.bestExtraNeeded
              );
              if (plan.valid && !blockedByTie) {
                const gate = await evaluateTempoGate(tournamentId);
                if (!gate.blocked) {
                  const ko = await startKnockoutPhase(tournamentId);
                  createdChallenges += ko.createdChallenges;
                  if (ko.rateLimited) rateLimited = true;
                }
              }
            }
          }
        }
      }
    }

    // Progression automatique en phase finale : clôture des séries, puis
    // création des parties suivantes en respectant le tempo (1 min entre les
    // parties d'une confrontation, 2 min 30 entre deux tours, aucune pause
    // pour l'Armageddon).
    if (tournament.status === "phase_finale") {
      const finalized = await finalizeKnockoutMatches(tournamentId);
      completedMatches += finalized.completedMatches;

      const gate = await evaluateTempoGate(tournamentId);
      if (!rateLimited) {
        const kResult = await createKnockoutChallenges(tournamentId, {
          blocked: gate.blocked,
        });
        createdChallenges += kResult.createdChallenges;
        if (kResult.rateLimited) rateLimited = true;
      }
    }

    await releaseSyncLock(lockKey, rateLimited ? { rateLimitedSeconds: 60 } : undefined);

    return {
      synced: true,
      checkedGames,
      updatedGames,
      createdChallenges,
      completedMatches,
      resetExpiredGames,
      forfeitedGames,
      rateLimited,
    };
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      await releaseSyncLock(lockKey, {
        rateLimitedSeconds: err.retryAfterSeconds,
      });
      return {
        synced: false,
        reason: err.message,
        checkedGames,
        updatedGames,
        createdChallenges,
        completedMatches,
        rateLimited: true,
      };
    }
    await releaseSyncLock(lockKey);
    if (err instanceof LichessApiError) {
      return {
        synced: false,
        reason: err.message,
        checkedGames,
        updatedGames,
        createdChallenges,
        completedMatches,
        rateLimited: false,
      };
    }
    throw err;
  }
}

/**
 * Synchronise tous les tournois actifs (poules, phase finale) ainsi que les
 * tournois planifiés en attente de lancement dont l'heure de début est atteinte.
 */
export async function syncAllActiveTournaments(): Promise<
  Array<{ tournamentId: string; result: SyncResult }>
> {
  const db = requireDb();
  const active = await db
    .select({
      id: tournaments.id,
      status: tournaments.status,
      startsAt: tournaments.startsAt,
    })
    .from(tournaments)
    .where(inArray(tournaments.status, ["inscriptions", "poules", "phase_finale"]));

  const now = Date.now();
  const eligible = active.filter((t) => {
    if (t.status !== "inscriptions") return true;
    return Boolean(t.startsAt && t.startsAt.getTime() <= now);
  });

  const results: Array<{ tournamentId: string; result: SyncResult }> = [];
  for (const t of eligible) {
    const result = await syncTournament(t.id, { force: false });
    results.push({ tournamentId: t.id, result });
    if (result.rateLimited) break;
  }
  return results;
}
