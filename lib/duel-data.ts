import { asc, eq, inArray, like } from "drizzle-orm";
import { requireDb } from "@/db";
import { syncStates, throneDuelGames, throneDuels } from "@/db/schema";
import type { ForfeitedGameSummary } from "./forfeit-notifications";
import { getNoShowKey, getNoShowKeysForGame, parseNoShowKey } from "./no-show";
import {
  DUEL_REGULAR_GAMES,
  evaluateSeries,
  type SeriesEvaluation,
} from "./series";

export interface LoadedDuelGameNoShow {
  absentSide: "white" | "black";
  deadlineIso: string;
}

export interface LoadedDuelGame {
  id: string;
  duelId: string;
  gameNumber: number;
  isArmageddon: boolean;
  whiteSide: "king" | "challenger";
  blackSide: "king" | "challenger";
  lichessGameId: string | null;
  lichessUrl: string | null;
  lichessStatus: string | null;
  status: "a_creer" | "creee" | "en_cours" | "terminee" | "annulee" | "expiree";
  result: "white" | "black" | "draw" | null;
  expiresAt: Date | null;
  updatedAt: Date;
  noShow: LoadedDuelGameNoShow | null;
}

export interface DuelTempo {
  message: string;
  resumeAtIso: string;
  serverNowIso: string;
}

export interface DuelOverview {
  duel: typeof throneDuels.$inferSelect;
  isPaused: boolean;
  tempo: DuelTempo | null;
  serverNowIso: string;
  games: LoadedDuelGame[];
  series: SeriesEvaluation;
  forfeitedGames: ForfeitedGameSummary[];
}

export function getDuelPauseKey(duelId: string): string {
  return `duelpause:${duelId}`;
}

export function getDuelTempoPrefix(duelId: string): string {
  return `dueltempo:${duelId}:`;
}

export function getDuelTempoKey(duelId: string, gameNumber: number): string {
  return `${getDuelTempoPrefix(duelId)}g${gameNumber}`;
}

export function getDuelNoShowKey(
  gameId: string,
  absentSide: "white" | "black"
): string {
  return getNoShowKey(`duel:${gameId}`, absentSide);
}

export function getDuelNoShowKeysForGame(gameId: string): [string, string] {
  return getNoShowKeysForGame(`duel:${gameId}`);
}

export function parseDuelNoShowKey(
  key: string
): { gameId: string; absentSide: "white" | "black" } | null {
  const parsed = parseNoShowKey(key);
  if (!parsed || !parsed.gameId.startsWith("duel:")) return null;
  return {
    gameId: parsed.gameId.slice("duel:".length),
    absentSide: parsed.absentSide,
  };
}

/**
 * Charge l'état complet d'un Duel pour le Trône (Roi vs Challenger).
 */
export async function loadDuelOverview(
  duelId: string
): Promise<DuelOverview | null> {
  const db = requireDb();

  const [duel] = await db
    .select()
    .from(throneDuels)
    .where(eq(throneDuels.id, duelId))
    .limit(1);

  if (!duel) return null;

  const [gameRows, pauseRows, tempoRows] = await Promise.all([
    db
      .select()
      .from(throneDuelGames)
      .where(eq(throneDuelGames.duelId, duelId))
      .orderBy(asc(throneDuelGames.gameNumber)),
    db
      .select({ key: syncStates.key })
      .from(syncStates)
      .where(eq(syncStates.key, getDuelPauseKey(duelId)))
      .limit(1),
    db
      .select({ key: syncStates.key, lockedUntil: syncStates.lockedUntil })
      .from(syncStates)
      .where(like(syncStates.key, `${getDuelTempoPrefix(duelId)}%`)),
  ]);

  const isPaused = pauseRows.length > 0;
  const now = new Date();

  let tempo: DuelTempo | null = null;
  for (const row of tempoRows) {
    if (!row.lockedUntil || row.lockedUntil.getTime() <= now.getTime()) continue;
    const suffix = row.key.slice(getDuelTempoPrefix(duelId).length);
    const match = /^g(\d+)$/.exec(suffix);
    if (!match) continue;
    tempo = {
      message: `Duel pour le Trône — la partie ${match[1]} reprend dans`,
      resumeAtIso: row.lockedUntil.toISOString(),
      serverNowIso: now.toISOString(),
    };
    break;
  }

  const createdKeys = gameRows
    .filter((g) => g.status === "creee")
    .flatMap((g) => getDuelNoShowKeysForGame(g.id));

  const noShowRows =
    createdKeys.length > 0 && !isPaused
      ? await db
          .select({ key: syncStates.key, lockedUntil: syncStates.lockedUntil })
          .from(syncStates)
          .where(inArray(syncStates.key, createdKeys))
      : [];

  const noShowByGameId = new Map<string, LoadedDuelGameNoShow>();
  for (const row of noShowRows) {
    const parsed = parseDuelNoShowKey(row.key);
    if (!parsed || !row.lockedUntil) continue;
    noShowByGameId.set(parsed.gameId, {
      absentSide: parsed.absentSide,
      deadlineIso: row.lockedUntil.toISOString(),
    });
  }

  const loadedGames: LoadedDuelGame[] = gameRows.map((g) => ({
    id: g.id,
    duelId: g.duelId,
    gameNumber: g.gameNumber,
    isArmageddon: g.isArmageddon,
    whiteSide: g.whiteSide === "challenger" ? "challenger" : "king",
    blackSide: g.blackSide === "king" ? "king" : "challenger",
    lichessGameId: g.lichessGameId,
    lichessUrl: g.lichessUrl,
    lichessStatus: g.lichessStatus,
    status: g.status,
    result: g.result,
    expiresAt: g.expiresAt,
    updatedAt: g.updatedAt,
    noShow: noShowByGameId.get(g.id) ?? null,
  }));

  const series = evaluateSeries(
    loadedGames.map((g) => ({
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

  const forfeitedGames: ForfeitedGameSummary[] = [];
  for (const g of loadedGames) {
    if (g.status !== "terminee" || g.lichessStatus !== "forfeit") continue;
    if (g.result !== "white" && g.result !== "black") continue;

    const winnerSide = g.result === "white" ? g.whiteSide : g.blackSide;
    const loserSide = winnerSide === "king" ? "challenger" : "king";

    forfeitedGames.push({
      gameId: g.id,
      matchId: duel.id,
      matchLabel: `${duel.title} — ${
        g.isArmageddon ? "Armageddon" : `Partie ${g.gameNumber}`
      }`,
      winnerId: winnerSide,
      winnerName:
        winnerSide === "king"
          ? duel.kingDisplayName
          : duel.challengerDisplayName,
      winnerUsername:
        winnerSide === "king"
          ? duel.kingLichessUsernameDisplay
          : duel.challengerLichessUsernameDisplay,
      loserId: loserSide,
      loserName:
        loserSide === "king"
          ? duel.kingDisplayName
          : duel.challengerDisplayName,
      loserUsername:
        loserSide === "king"
          ? duel.kingLichessUsernameDisplay
          : duel.challengerLichessUsernameDisplay,
      updatedAtIso: g.updatedAt.toISOString(),
    });
  }

  return {
    duel,
    isPaused,
    tempo,
    serverNowIso: now.toISOString(),
    games: loadedGames,
    series,
    forfeitedGames,
  };
}
