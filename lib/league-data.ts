import { asc, eq, inArray } from "drizzle-orm";
import { requireDb } from "@/db";
import {
  challengerLeagues,
  challengerMatches,
  challengerPlayers,
  challengerRounds,
  syncStates,
  throneDuels,
} from "@/db/schema";
import type { ForfeitedGameSummary } from "./forfeit-notifications";
import { computeLeagueStandings, hasLeagueFirstPlaceTie } from "./league-schedule";
import { getNoShowKey, getNoShowKeysForGame, parseNoShowKey } from "./no-show";
import type { FinishedGroupGame, StandingRow } from "./standings";

export interface LoadedLeagueMatchNoShow {
  absentSide: "white" | "black";
  deadlineIso: string;
}

export interface LoadedLeagueMatch {
  id: string;
  leagueId: string;
  roundId: string;
  roundNumber: number;
  whitePlayerId: string;
  blackPlayerId: string;
  lichessGameId: string | null;
  lichessUrl: string | null;
  lichessStatus: string | null;
  status: "a_creer" | "creee" | "en_cours" | "terminee" | "annulee" | "expiree";
  result: "white" | "black" | "draw" | null;
  expiresAt: Date | null;
  updatedAt: Date;
  noShow: LoadedLeagueMatchNoShow | null;
}

export interface LoadedLeagueRound {
  id: string;
  leagueId: string;
  roundNumber: number;
  opensAt: Date;
  scheduledAt: Date;
  graceEndsAt: Date;
  closesAt: Date;
  status: "a_jouer" | "en_cours" | "termine" | "annule";
  challengesCreatedAt: Date | null;
  matches: LoadedLeagueMatch[];
}

export interface LoadedLeaguePlayer {
  id: string;
  displayName: string;
  lichessUsername: string;
  lichessUsernameDisplay: string;
}

export interface LeagueOverview {
  league: typeof challengerLeagues.$inferSelect;
  isPaused: boolean;
  serverNowIso: string;
  players: LoadedLeaguePlayer[];
  playerMap: Map<string, LoadedLeaguePlayer>;
  rounds: LoadedLeagueRound[];
  matches: LoadedLeagueMatch[];
  standings: StandingRow[];
  hasFirstPlaceTie: boolean;
  forfeitedGames: ForfeitedGameSummary[];
  linkedDuel: { id: string; title: string; status: string } | null;
}

export function getLeaguePauseKey(leagueId: string): string {
  return `leaguepause:${leagueId}`;
}

export function getLeagueNoShowKey(matchId: string, absentSide: "white" | "black"): string {
  return getNoShowKey(`league:${matchId}`, absentSide);
}

export function getLeagueNoShowKeysForMatch(matchId: string): [string, string] {
  return getNoShowKeysForGame(`league:${matchId}`);
}

export function parseLeagueNoShowKey(
  key: string
): { matchId: string; absentSide: "white" | "black" } | null {
  const parsed = parseNoShowKey(key);
  if (!parsed || !parsed.gameId.startsWith("league:")) return null;
  return {
    matchId: parsed.gameId.slice("league:".length),
    absentSide: parsed.absentSide,
  };
}

/**
 * Charge l'état complet d'une Ligue des Challengers (classement, journées,
 * matchs, absences, forfaits récents et lien éventuel vers le Duel pour le Trône).
 */
export async function loadLeagueOverview(
  leagueId: string
): Promise<LeagueOverview | null> {
  const db = requireDb();

  const [league] = await db
    .select()
    .from(challengerLeagues)
    .where(eq(challengerLeagues.id, leagueId))
    .limit(1);

  if (!league) return null;

  const [playerRows, roundRows, matchRows, pauseRows, duelRows] = await Promise.all([
    db
      .select({
        id: challengerPlayers.id,
        displayName: challengerPlayers.displayName,
        lichessUsername: challengerPlayers.lichessUsername,
        lichessUsernameDisplay: challengerPlayers.lichessUsernameDisplay,
      })
      .from(challengerPlayers)
      .where(eq(challengerPlayers.leagueId, leagueId))
      .orderBy(asc(challengerPlayers.createdAt)),
    db
      .select()
      .from(challengerRounds)
      .where(eq(challengerRounds.leagueId, leagueId))
      .orderBy(asc(challengerRounds.roundNumber)),
    db
      .select()
      .from(challengerMatches)
      .where(eq(challengerMatches.leagueId, leagueId))
      .orderBy(asc(challengerMatches.roundNumber), asc(challengerMatches.createdAt)),
    db
      .select({ key: syncStates.key })
      .from(syncStates)
      .where(eq(syncStates.key, getLeaguePauseKey(leagueId)))
      .limit(1),
    db
      .select({
        id: throneDuels.id,
        title: throneDuels.title,
        status: throneDuels.status,
      })
      .from(throneDuels)
      .where(eq(throneDuels.leagueId, leagueId))
      .limit(1),
  ]);

  const isPaused = pauseRows.length > 0;
  const now = new Date();

  const createdKeys = matchRows
    .filter((m) => m.status === "creee")
    .flatMap((m) => getLeagueNoShowKeysForMatch(m.id));

  const noShowRows =
    createdKeys.length > 0 && !isPaused
      ? await db
          .select({ key: syncStates.key, lockedUntil: syncStates.lockedUntil })
          .from(syncStates)
          .where(inArray(syncStates.key, createdKeys))
      : [];

  const noShowByMatchId = new Map<string, LoadedLeagueMatchNoShow>();
  for (const row of noShowRows) {
    const parsed = parseLeagueNoShowKey(row.key);
    if (!parsed || !row.lockedUntil) continue;
    noShowByMatchId.set(parsed.matchId, {
      absentSide: parsed.absentSide,
      deadlineIso: row.lockedUntil.toISOString(),
    });
  }

  const loadedMatches: LoadedLeagueMatch[] = matchRows.map((m) => ({
    id: m.id,
    leagueId: m.leagueId,
    roundId: m.roundId,
    roundNumber: m.roundNumber,
    whitePlayerId: m.whitePlayerId,
    blackPlayerId: m.blackPlayerId,
    lichessGameId: m.lichessGameId,
    lichessUrl: m.lichessUrl,
    lichessStatus: m.lichessStatus,
    status: m.status,
    result: m.result,
    expiresAt: m.expiresAt,
    updatedAt: m.updatedAt,
    noShow: noShowByMatchId.get(m.id) ?? null,
  }));

  const matchesByRoundId = new Map<string, LoadedLeagueMatch[]>();
  for (const m of loadedMatches) {
    const list = matchesByRoundId.get(m.roundId) ?? [];
    list.push(m);
    matchesByRoundId.set(m.roundId, list);
  }

  const rounds: LoadedLeagueRound[] = roundRows.map((r) => ({
    id: r.id,
    leagueId: r.leagueId,
    roundNumber: r.roundNumber,
    opensAt: r.opensAt,
    scheduledAt: r.scheduledAt,
    graceEndsAt: r.graceEndsAt,
    closesAt: r.closesAt,
    status: r.status,
    challengesCreatedAt: r.challengesCreatedAt,
    matches: matchesByRoundId.get(r.id) ?? [],
  }));

  const finishedGames: FinishedGroupGame[] = [];
  for (const m of loadedMatches) {
    if (m.status === "terminee" && m.result !== null) {
      finishedGames.push({
        whitePlayerId: m.whitePlayerId,
        blackPlayerId: m.blackPlayerId,
        result: m.result,
      });
    }
  }

  const standings = computeLeagueStandings(playerRows, finishedGames);
  const hasFirstPlaceTie = hasLeagueFirstPlaceTie(standings);
  const playerMap = new Map(playerRows.map((p) => [p.id, p]));

  const forfeitedGames: ForfeitedGameSummary[] = [];
  for (const m of loadedMatches) {
    if (m.status !== "terminee" || m.lichessStatus !== "forfeit") continue;
    if (m.result !== "white" && m.result !== "black") continue;

    const winnerId = m.result === "white" ? m.whitePlayerId : m.blackPlayerId;
    const loserId = m.result === "white" ? m.blackPlayerId : m.whitePlayerId;
    const winner = playerMap.get(winnerId);
    const loser = playerMap.get(loserId);
    if (!winner || !loser) continue;

    forfeitedGames.push({
      gameId: m.id,
      matchId: m.id,
      matchLabel: `${league.name} — Journée ${m.roundNumber}`,
      winnerId: winner.id,
      winnerName: winner.displayName,
      winnerUsername: winner.lichessUsernameDisplay,
      loserId: loser.id,
      loserName: loser.displayName,
      loserUsername: loser.lichessUsernameDisplay,
      updatedAtIso: m.updatedAt.toISOString(),
    });
  }

  return {
    league,
    isPaused,
    serverNowIso: now.toISOString(),
    players: playerRows,
    playerMap,
    rounds,
    matches: loadedMatches,
    standings,
    hasFirstPlaceTie,
    forfeitedGames,
    linkedDuel: duelRows[0] ?? null,
  };
}
