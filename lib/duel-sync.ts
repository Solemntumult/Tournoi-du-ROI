import { and, asc, eq, inArray, like } from "drizzle-orm";
import { requireDb } from "@/db";
import {
  auditLogs,
  syncStates,
  throneDuelGames,
  throneDuels,
} from "@/db/schema";
import {
  getDuelNoShowKey,
  getDuelNoShowKeysForGame,
  getDuelPauseKey,
  getDuelTempoKey,
  getDuelTempoPrefix,
  parseDuelNoShowKey,
} from "./duel-data";
import type { ForfeitedGameSummary } from "./forfeit-notifications";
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
import {
  DUEL_REGULAR_GAMES,
  drawArmageddonColors,
  evaluateSeries,
  getSeriesGameColors,
  resolveKnockoutGameSlot,
} from "./series";
import { TEMPO_KNOCKOUT_BETWEEN_GAMES_MS } from "./tempo";

const MIN_SYNC_INTERVAL_MS = 15 * 1000;
const LOCK_DURATION_MS = 25 * 1000;
const RATE_LIMIT_WAIT_MS = 60 * 1000;

export interface DuelSyncResult {
  synced: boolean;
  paused?: boolean;
  reason?: string;
  checkedGames: number;
  updatedGames: number;
  createdChallenges: number;
  duelCompleted: boolean;
  forfeitedGames?: ForfeitedGameSummary[];
  rateLimited: boolean;
}

async function acquireDuelSyncLock(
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

async function releaseDuelSyncLock(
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

export async function isDuelPaused(duelId: string): Promise<boolean> {
  const db = requireDb();
  const [row] = await db
    .select({ key: syncStates.key })
    .from(syncStates)
    .where(eq(syncStates.key, getDuelPauseKey(duelId)))
    .limit(1);
  return Boolean(row);
}

export async function getPausedDuelIds(
  duelIds: readonly string[]
): Promise<Set<string>> {
  if (duelIds.length === 0) return new Set();
  const db = requireDb();
  const keys = duelIds.map((id) => getDuelPauseKey(id));
  const rows = await db
    .select({ key: syncStates.key })
    .from(syncStates)
    .where(inArray(syncStates.key, keys));

  const paused = new Set<string>();
  for (const row of rows) {
    if (row.key.startsWith("duelpause:")) {
      paused.add(row.key.slice("duelpause:".length));
    }
  }
  return paused;
}

async function clearDuelTempoRows(duelId: string): Promise<void> {
  const db = requireDb();
  const rows = await db
    .select({ key: syncStates.key })
    .from(syncStates)
    .where(like(syncStates.key, `${getDuelTempoPrefix(duelId)}%`));
  if (rows.length > 0) {
    await db
      .delete(syncStates)
      .where(inArray(syncStates.key, rows.map((r) => r.key)));
  }
}

export async function setDuelPaused(
  duelId: string,
  paused: boolean,
  reason?: string
): Promise<{ paused: boolean; resetExpiredGames: number }> {
  const db = requireDb();
  const [duel] = await db
    .select({ id: throneDuels.id, status: throneDuels.status })
    .from(throneDuels)
    .where(eq(throneDuels.id, duelId))
    .limit(1);

  if (!duel) throw new Error("Duel introuvable.");
  if (duel.status === "termine") {
    throw new Error("Un duel terminé ne peut pas être mis en pause.");
  }

  const pauseKey = getDuelPauseKey(duelId);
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
      await db.insert(syncStates).values({ key: pauseKey, updatedAt: now });
    }
  } else {
    await db.delete(syncStates).where(eq(syncStates.key, pauseKey));
    const gameRows = await db
      .select({ id: throneDuelGames.id })
      .from(throneDuelGames)
      .where(eq(throneDuelGames.duelId, duelId));

    if (gameRows.length > 0) {
      const noShowKeys = gameRows.flatMap((g) => getDuelNoShowKeysForGame(g.id));
      await db.delete(syncStates).where(inArray(syncStates.key, noShowKeys));

      const updated = await db
        .update(throneDuelGames)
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
            eq(throneDuelGames.duelId, duelId),
            eq(throneDuelGames.status, "expiree")
          )
        )
        .returning({ id: throneDuelGames.id });
      resetExpiredGames = updated.length;
    }
  }

  await db.insert(auditLogs).values({
    tournamentId: null,
    action: paused ? "pause_duel" : "resume_duel",
    entityType: "duel",
    entityId: duelId,
    reason: reason?.trim() || null,
    details: { status: duel.status, resetExpiredGames },
  });

  return { paused, resetExpiredGames };
}

async function createDuelGameChallenge(params: {
  duel: typeof throneDuels.$inferSelect;
  gameNumber: number;
  isArmageddon: boolean;
  existingGame?: typeof throneDuelGames.$inferSelect | null;
}): Promise<boolean> {
  const { duel, gameNumber, isArmageddon, existingGame } = params;
  const db = requireDb();

  // Lorsqu'on réutilise une ligne `a_creer` (ex: après expiration et reprise),
  // on conserve ses couleurs déjà tirées (essentiel pour l'équité de l'Armageddon).
  const colors = existingGame
    ? {
        whitePlayerId: existingGame.whiteSide,
        blackPlayerId: existingGame.blackSide,
      }
    : isArmageddon
      ? drawArmageddonColors("king", "challenger")
      : getSeriesGameColors("king", "challenger", gameNumber);

  const whiteSide = colors.whitePlayerId === "challenger" ? "challenger" : "king";
  const blackSide = colors.blackPlayerId === "king" ? "king" : "challenger";

  const whiteUsername =
    whiteSide === "king"
      ? duel.kingLichessUsernameDisplay
      : duel.challengerLichessUsernameDisplay;
  const blackUsername =
    blackSide === "king"
      ? duel.kingLichessUsernameDisplay
      : duel.challengerLichessUsernameDisplay;

  const clockLimitSeconds = isArmageddon
    ? duel.armageddonLimitSeconds
    : duel.clockLimitSeconds;
  const clockIncrementSeconds = isArmageddon
    ? duel.armageddonIncrementSeconds
    : duel.clockIncrementSeconds;

  const expiresAtMs = Date.now() + duel.roundWindowHours * 60 * 60 * 1000;
  const gameLabel = isArmageddon ? "Armageddon" : `Partie ${gameNumber}`;

  const challenge = await createOpenChallenge({
    whiteUsername,
    blackUsername,
    clockLimitSeconds,
    clockIncrementSeconds,
    rated: duel.rated,
    expiresAtMs,
    name: `${duel.title} - ${gameLabel}`,
  });

  if (existingGame) {
    await db
      .update(throneDuelGames)
      .set({
        whiteSide,
        blackSide,
        lichessGameId: challenge.id,
        lichessUrl: challenge.url,
        lichessStatus: "created",
        status: "creee",
        result: null,
        expiresAt: new Date(expiresAtMs),
        updatedAt: new Date(),
      })
      .where(eq(throneDuelGames.id, existingGame.id));
  } else {
    await db.insert(throneDuelGames).values({
      duelId: duel.id,
      gameNumber,
      isArmageddon,
      whiteSide,
      blackSide,
      lichessGameId: challenge.id,
      lichessUrl: challenge.url,
      lichessStatus: "created",
      status: "creee",
      expiresAt: new Date(expiresAtMs),
    });
  }

  return true;
}

/**
 * Démarre un Duel pour le Trône en attente : passe en `en_cours` et crée la Partie 1.
 */
export async function startThroneDuel(duelId: string): Promise<{
  started: boolean;
  alreadyStarted: boolean;
  createdChallenges: number;
  rateLimited: boolean;
}> {
  const db = requireDb();

  const [duel] = await db
    .select()
    .from(throneDuels)
    .where(eq(throneDuels.id, duelId))
    .limit(1);

  if (!duel) throw new Error("Duel introuvable.");
  if (duel.status !== "en_attente") {
    return {
      started: false,
      alreadyStarted: true,
      createdChallenges: 0,
      rateLimited: false,
    };
  }
  if (await isDuelPaused(duelId)) {
    throw new Error("Le duel est en pause. Reprenez-le avant de le lancer.");
  }

  const [claimed] = await db
    .update(throneDuels)
    .set({ status: "en_cours", updatedAt: new Date() })
    .where(
      and(eq(throneDuels.id, duelId), eq(throneDuels.status, "en_attente"))
    )
    .returning();

  if (!claimed) {
    return {
      started: false,
      alreadyStarted: true,
      createdChallenges: 0,
      rateLimited: false,
    };
  }

  await clearDuelTempoRows(duelId);

  let createdChallenges = 0;
  let rateLimited = false;
  try {
    const ok = await createDuelGameChallenge({
      duel: claimed,
      gameNumber: 1,
      isArmageddon: false,
    });
    if (ok) createdChallenges = 1;
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      rateLimited = true;
    } else {
      throw err;
    }
  }

  await db.insert(auditLogs).values({
    tournamentId: null,
    action: "start_duel",
    entityType: "duel",
    entityId: duelId,
    reason: null,
    details: {
      king: duel.kingLichessUsernameDisplay,
      challenger: duel.challengerLichessUsernameDisplay,
    },
  });

  return {
    started: true,
    alreadyStarted: false,
    createdChallenges,
    rateLimited,
  };
}

async function evaluateDuelTempoGate(
  duelId: string,
  nextGameNumber: number,
  now: Date = new Date()
): Promise<{ blocked: boolean }> {
  const db = requireDb();
  const prefix = getDuelTempoPrefix(duelId);
  const targetKey = getDuelTempoKey(duelId, nextGameNumber);

  const tempoRows = await db
    .select()
    .from(syncStates)
    .where(like(syncStates.key, `${prefix}%`));

  const staleKeys = tempoRows
    .filter((r) => r.key !== targetKey)
    .map((r) => r.key);
  if (staleKeys.length > 0) {
    await db.delete(syncStates).where(inArray(syncStates.key, staleKeys));
  }

  const existing = tempoRows.find((r) => r.key === targetKey);
  if (!existing) {
    const deadline = new Date(now.getTime() + TEMPO_KNOCKOUT_BETWEEN_GAMES_MS);
    await db.insert(syncStates).values({
      key: targetKey,
      lockedUntil: deadline,
      updatedAt: now,
    });
    return { blocked: true };
  }

  if (existing.lockedUntil && existing.lockedUntil.getTime() > now.getTime()) {
    return { blocked: true };
  }

  return { blocked: false };
}

async function processDuelNoShowForfeits(
  duel: typeof throneDuels.$inferSelect
): Promise<{
  forfeitedGames: number;
  forfeitedSummaries: ForfeitedGameSummary[];
  rateLimited: boolean;
}> {
  const db = requireDb();
  const allGames = await db
    .select()
    .from(throneDuelGames)
    .where(eq(throneDuelGames.duelId, duel.id));

  const createdGames = allGames.filter((g) => g.status === "creee");
  const allKeys = allGames.flatMap((g) => getDuelNoShowKeysForGame(g.id));
  const existingRows =
    allKeys.length > 0
      ? await db
          .select()
          .from(syncStates)
          .where(inArray(syncStates.key, allKeys))
      : [];

  const createdIds = new Set(createdGames.map((g) => g.id));
  const staleKeys = existingRows
    .filter((row) => {
      const parsed = parseDuelNoShowKey(row.key);
      return parsed !== null && !createdIds.has(parsed.gameId);
    })
    .map((row) => row.key);

  if (staleKeys.length > 0) {
    await db.delete(syncStates).where(inArray(syncStates.key, staleKeys));
  }

  if (createdGames.length === 0) {
    return { forfeitedGames: 0, forfeitedSummaries: [], rateLimited: false };
  }

  let statusMap;
  try {
    statusMap = await fetchUsersStatus([
      duel.kingLichessUsername,
      duel.challengerLichessUsername,
    ]);
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      return { forfeitedGames: 0, forfeitedSummaries: [], rateLimited: true };
    }
    return { forfeitedGames: 0, forfeitedSummaries: [], rateLimited: false };
  }

  const timerByGame = new Map<
    string,
    { absentSide: "white" | "black"; deadlineMs: number | null }
  >();
  for (const row of existingRows) {
    const parsed = parseDuelNoShowKey(row.key);
    if (!parsed || !createdIds.has(parsed.gameId)) continue;
    timerByGame.set(parsed.gameId, {
      absentSide: parsed.absentSide,
      deadlineMs: row.lockedUntil ? row.lockedUntil.getTime() : null,
    });
  }

  const now = new Date();
  const nowMs = now.getTime();
  let forfeitedGames = 0;
  const forfeitedSummaries: ForfeitedGameSummary[] = [];

  for (const game of createdGames) {
    const whiteUsername =
      game.whiteSide === "king"
        ? duel.kingLichessUsername
        : duel.challengerLichessUsername;
    const blackUsername =
      game.blackSide === "king"
        ? duel.kingLichessUsername
        : duel.challengerLichessUsername;

    const whiteOnline = Boolean(
      statusMap.get(whiteUsername.toLowerCase())?.online
    );
    const blackOnline = Boolean(
      statusMap.get(blackUsername.toLowerCase())?.online
    );

    const existing = timerByGame.get(game.id) ?? null;
    const decision = evaluateNoShow({
      whiteOnline,
      blackOnline,
      existingAbsentSide: existing?.absentSide ?? null,
      existingDeadlineMs: existing?.deadlineMs ?? null,
      nowMs,
    });

    const gameKeys = getDuelNoShowKeysForGame(game.id);

    if (decision.action === "clear") {
      if (existing) {
        await db.delete(syncStates).where(inArray(syncStates.key, gameKeys));
      }
      continue;
    }

    if (decision.action === "keep") continue;

    if (decision.action === "start") {
      const targetKey = getDuelNoShowKey(game.id, decision.absentSide);
      const otherKey = getDuelNoShowKey(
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

    if (game.lichessGameId) {
      try {
        await cancelChallenge(game.lichessGameId);
      } catch {
        // Best effort.
      }
    }

    await db
      .update(throneDuelGames)
      .set({
        status: "terminee",
        result: decision.winnerSide,
        lichessStatus: "forfeit",
        updatedAt: now,
      })
      .where(eq(throneDuelGames.id, game.id));
    forfeitedGames += 1;

    await db.delete(syncStates).where(inArray(syncStates.key, gameKeys));

    const winnerRole =
      decision.winnerSide === "white" ? game.whiteSide : game.blackSide;
    const loserRole = winnerRole === "king" ? "challenger" : "king";
    const winnerName =
      winnerRole === "king"
        ? duel.kingDisplayName
        : duel.challengerDisplayName;
    const winnerUsername =
      winnerRole === "king"
        ? duel.kingLichessUsernameDisplay
        : duel.challengerLichessUsernameDisplay;
    const loserName =
      loserRole === "king" ? duel.kingDisplayName : duel.challengerDisplayName;
    const loserUsername =
      loserRole === "king"
        ? duel.kingLichessUsernameDisplay
        : duel.challengerLichessUsernameDisplay;

    await db.insert(auditLogs).values({
      tournamentId: null,
      action: "duel_auto_forfeit",
      entityType: "duel_game",
      entityId: game.id,
      reason: `Forfait automatique (Duel) : @${loserUsername} hors ligne pendant 1 minute alors que @${winnerUsername} était en ligne.`,
      details: {
        duelId: duel.id,
        gameNumber: game.gameNumber,
        winnerRole,
      },
    });

    forfeitedSummaries.push({
      gameId: game.id,
      matchId: duel.id,
      matchLabel: `${duel.title} — ${
        game.isArmageddon ? "Armageddon" : `Partie ${game.gameNumber}`
      }`,
      winnerId: winnerRole,
      winnerName,
      winnerUsername,
      loserId: loserRole,
      loserName,
      loserUsername,
      updatedAtIso: now.toISOString(),
    });
  }

  return { forfeitedGames, forfeitedSummaries, rateLimited: false };
}

/**
 * Synchronise un Duel pour le Trône avec Lichess, gère les pauses d'1 minute
 * entre parties, l'Armageddon immédiat en cas d'égalité 3–3, et le couronnement final.
 */
export async function syncDuel(
  duelId: string,
  options?: { force?: boolean }
): Promise<DuelSyncResult> {
  const db = requireDb();
  const lockKey = `duel:${duelId}`;
  const force = options?.force ?? false;

  const lock = await acquireDuelSyncLock(lockKey, force);
  if (!lock.acquired) {
    return {
      synced: false,
      reason: lock.reason,
      checkedGames: 0,
      updatedGames: 0,
      createdChallenges: 0,
      duelCompleted: false,
      rateLimited: false,
    };
  }

  let checkedGames = 0;
  let updatedGames = 0;
  let createdChallenges = 0;
  let duelCompleted = false;
  let forfeitedGames: ForfeitedGameSummary[] = [];
  let rateLimited = false;

  try {
    const [duel] = await db
      .select()
      .from(throneDuels)
      .where(eq(throneDuels.id, duelId))
      .limit(1);

    if (!duel) {
      await releaseDuelSyncLock(lockKey);
      return {
        synced: false,
        reason: "Duel introuvable.",
        checkedGames: 0,
        updatedGames: 0,
        createdChallenges: 0,
        duelCompleted: false,
        rateLimited: false,
      };
    }

    const paused = await isDuelPaused(duelId);

    if (duel.status === "en_attente") {
      if (
        !paused &&
        duel.scheduledAt &&
        duel.scheduledAt.getTime() <= Date.now()
      ) {
        const started = await startThroneDuel(duelId);
        createdChallenges += started.createdChallenges;
        if (started.rateLimited) rateLimited = true;
      }

      await releaseDuelSyncLock(
        lockKey,
        rateLimited ? { rateLimitedSeconds: 60 } : undefined
      );
      return {
        synced: true,
        paused,
        checkedGames: 0,
        updatedGames: 0,
        createdChallenges,
        duelCompleted: false,
        rateLimited,
      };
    }

    const activeGames = await db
      .select()
      .from(throneDuelGames)
      .where(
        and(
          eq(throneDuelGames.duelId, duelId),
          inArray(throneDuelGames.status, ["creee", "en_cours"])
        )
      );

    const gameIds = activeGames
      .map((g) => g.lichessGameId)
      .filter((id): id is string => Boolean(id));
    checkedGames = gameIds.length;

    if (gameIds.length > 0) {
      const exported = await exportGamesByIds(gameIds);

      for (const game of activeGames) {
        if (!game.lichessGameId) continue;
        let remote = exported.get(game.lichessGameId);

        if (!remote && game.status === "creee" && !rateLimited) {
          try {
            const challengeInfo = await fetchChallengeStatus(game.lichessGameId);
            if (challengeInfo?.status === "accepted") {
              await db
                .update(throneDuelGames)
                .set({
                  status: "en_cours",
                  lichessStatus: "accepted",
                  updatedAt: new Date(),
                })
                .where(eq(throneDuelGames.id, game.id));
              updatedGames += 1;
              continue;
            }
            if (challengeInfo === null) {
              const single = await exportGame(game.lichessGameId);
              if (single) {
                if (isLichessGameFinished(single.status)) {
                  remote = single;
                } else {
                  await db
                    .update(throneDuelGames)
                    .set({
                      status: "en_cours",
                      lichessStatus: single.status,
                      updatedAt: new Date(),
                    })
                    .where(eq(throneDuelGames.id, game.id));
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
            game.status === "creee" &&
            game.expiresAt &&
            game.expiresAt.getTime() < Date.now()
          ) {
            await db
              .update(throneDuelGames)
              .set({ status: "expiree", updatedAt: new Date() })
              .where(eq(throneDuelGames.id, game.id));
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
            game.status !== nextStatus ||
            game.lichessStatus !== remote.status
          ) {
            await db
              .update(throneDuelGames)
              .set({
                status: nextStatus,
                lichessStatus: remote.status,
                updatedAt: new Date(),
              })
              .where(eq(throneDuelGames.id, game.id));
            updatedGames += 1;
          }
          continue;
        }

        const result = normalizeLichessResult(remote);
        if (!result) continue;

        await db
          .update(throneDuelGames)
          .set({
            status: "terminee",
            lichessStatus: remote.status,
            result,
            updatedAt: new Date(),
          })
          .where(eq(throneDuelGames.id, game.id));
        updatedGames += 1;
      }
    }

    if (paused) {
      await releaseDuelSyncLock(
        lockKey,
        rateLimited ? { rateLimitedSeconds: 60 } : undefined
      );
      return {
        synced: true,
        paused: true,
        reason: "Duel en pause.",
        checkedGames,
        updatedGames,
        createdChallenges: 0,
        duelCompleted: false,
        rateLimited,
      };
    }

    if (duel.status === "en_cours" && !rateLimited) {
      const noShow = await processDuelNoShowForfeits(duel);
      updatedGames += noShow.forfeitedGames;
      forfeitedGames = noShow.forfeitedSummaries;
      if (noShow.rateLimited) rateLimited = true;
    }

    if (duel.status === "en_cours") {
      const allGames = await db
        .select()
        .from(throneDuelGames)
        .where(eq(throneDuelGames.duelId, duelId))
        .orderBy(asc(throneDuelGames.gameNumber));

      const evaluation = evaluateSeries(
        allGames.map((g) => ({
          gameNumber: g.gameNumber,
          isArmageddon: g.isArmageddon,
          whitePlayerId: g.whiteSide,
          blackPlayerId: g.blackSide,
          status: g.status,
          result: g.result,
        })),
        "king",
        "challenger",
        DUEL_REGULAR_GAMES
      );

      if (evaluation.isComplete && evaluation.winnerId) {
        for (const g of allGames) {
          if (g.status === "creee" && g.lichessGameId) {
            try {
              await cancelChallenge(g.lichessGameId);
            } catch {
              // Best effort.
            }
            await db
              .update(throneDuelGames)
              .set({ status: "annulee", updatedAt: new Date() })
              .where(eq(throneDuelGames.id, g.id));
          }
        }

        const winnerSide =
          evaluation.winnerId === "challenger" ? "challenger" : "king";
        const now = new Date();
        await db
          .update(throneDuels)
          .set({
            status: "termine",
            winnerSide,
            winnerDisplayName:
              winnerSide === "king"
                ? duel.kingDisplayName
                : duel.challengerDisplayName,
            winnerLichessUsername:
              winnerSide === "king"
                ? duel.kingLichessUsername
                : duel.challengerLichessUsername,
            winnerLichessUsernameDisplay:
              winnerSide === "king"
                ? duel.kingLichessUsernameDisplay
                : duel.challengerLichessUsernameDisplay,
            crownedAt: now,
            updatedAt: now,
          })
          .where(eq(throneDuels.id, duelId));
        await clearDuelTempoRows(duelId);
        duelCompleted = true;
      } else if (
        !rateLimited &&
        evaluation.nextGameNumber !== null &&
        evaluation.nextAction !== "wait" &&
        evaluation.nextAction !== "complete"
      ) {
        const nextNum = evaluation.nextGameNumber;
        const isArmageddon = evaluation.nextAction === "create_armageddon";
        // Evite tout doublon tout en réutilisant une ligne `a_creer` (ex: après
        // expiration et reprise du duel).
        const existingSlot = resolveKnockoutGameSlot(allGames, nextNum);

        if (existingSlot !== undefined) {
          let blocked = false;
          if (!isArmageddon && nextNum > 1) {
            const gate = await evaluateDuelTempoGate(duelId, nextNum);
            blocked = gate.blocked;
          }

          if (!blocked) {
            try {
              const ok = await createDuelGameChallenge({
                duel,
                gameNumber: nextNum,
                isArmageddon,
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
        }
      }
    }

    await releaseDuelSyncLock(
      lockKey,
      rateLimited ? { rateLimitedSeconds: 60 } : undefined
    );

    return {
      synced: true,
      checkedGames,
      updatedGames,
      createdChallenges,
      duelCompleted,
      forfeitedGames,
      rateLimited,
    };
  } catch (err) {
    if (err instanceof LichessRateLimitError) {
      await releaseDuelSyncLock(lockKey, {
        rateLimitedSeconds: err.retryAfterSeconds,
      });
      return {
        synced: false,
        reason: err.message,
        checkedGames,
        updatedGames,
        createdChallenges,
        duelCompleted,
        rateLimited: true,
      };
    }
    await releaseDuelSyncLock(lockKey);
    if (err instanceof LichessApiError) {
      return {
        synced: false,
        reason: err.message,
        checkedGames,
        updatedGames,
        createdChallenges,
        duelCompleted,
        rateLimited: false,
      };
    }
    throw err;
  }
}

export async function syncAllActiveDuels(): Promise<
  Array<{ duelId: string; result: DuelSyncResult }>
> {
  const db = requireDb();
  const active = await db
    .select({
      id: throneDuels.id,
      status: throneDuels.status,
      scheduledAt: throneDuels.scheduledAt,
    })
    .from(throneDuels)
    .where(inArray(throneDuels.status, ["en_attente", "en_cours"]));

  const now = Date.now();
  const eligible = active.filter((d) => {
    if (d.status !== "en_attente") return true;
    return Boolean(d.scheduledAt && d.scheduledAt.getTime() <= now);
  });

  const results: Array<{ duelId: string; result: DuelSyncResult }> = [];
  for (const d of eligible) {
    const result = await syncDuel(d.id, { force: false });
    results.push({ duelId: d.id, result });
    if (result.rateLimited) break;
  }
  return results;
}
