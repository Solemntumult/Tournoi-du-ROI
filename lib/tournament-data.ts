import { asc, eq, inArray, like } from "drizzle-orm";
import { requireDb } from "@/db";
import { games, groups, matches, players, syncStates, tournaments } from "@/db/schema";
import {
  computeGroupStandings,
  rankBestThirds,
  type FinishedGroupGame,
  type StandingRow,
} from "./standings";
import { computeBracketPlan } from "./tournament-rules";
import { evaluateSeries, type SeriesEvaluation } from "./series";
import { getNoShowKeysForGame, parseNoShowKey } from "./no-show";
import { PHASE_LABELS } from "./bracket";
import type { ForfeitedGameSummary } from "./forfeit-notifications";
import {
  describeTempoSignature,
  getTempoPrefix,
  parseTempoKey,
  type TempoKind,
} from "./tempo";

export interface LoadedGameNoShow {
  absentSide: "white" | "black";
  deadlineIso: string;
}

export interface LoadedGame {
  id: string;
  matchId: string;
  gameNumber: number;
  isArmageddon: boolean;
  whitePlayerId: string;
  blackPlayerId: string;
  lichessGameId: string | null;
  lichessUrl: string | null;
  lichessStatus: string | null;
  status: "a_creer" | "creee" | "en_cours" | "terminee" | "annulee" | "expiree";
  result: "white" | "black" | "draw" | null;
  expiresAt: Date | null;
  updatedAt: Date;
  noShow: LoadedGameNoShow | null;
}

export interface LoadedMatch {
  id: string;
  tournamentId: string;
  phase: "poule" | "seizieme" | "huitieme" | "quart" | "demi" | "finale" | "armageddon";
  groupId: string | null;
  round: number;
  bracketSlot: number | null;
  playerAId: string | null;
  playerBId: string | null;
  status: "a_jouer" | "en_cours" | "termine" | "annule";
  winnerId: string | null;
  nextMatchId: string | null;
  nextMatchSlot: string | null;
  games: LoadedGame[];
  series: SeriesEvaluation | null;
}

export interface LoadedPlayer {
  id: string;
  displayName: string;
  lichessUsername: string;
  lichessUsernameDisplay: string;
  groupId: string | null;
}

export interface LoadedGroupOverview {
  id: string;
  name: string;
  players: LoadedPlayer[];
  standings: StandingRow[];
  matches: LoadedMatch[];
  isComplete: boolean;
}

export interface LoadedTempo {
  signature: string;
  kind: TempoKind;
  message: string;
  resumeAtIso: string;
  serverNowIso: string;
}

export interface TournamentOverview {
  tournament: typeof tournaments.$inferSelect;
  isPaused: boolean;
  tempo: LoadedTempo | null;
  serverNowIso: string;
  players: LoadedPlayer[];
  playerMap: Map<string, LoadedPlayer>;
  groups: LoadedGroupOverview[];
  groupMatches: LoadedMatch[];
  knockoutMatches: LoadedMatch[];
  forfeitedGames: ForfeitedGameSummary[];
  bestThirds: StandingRow[];
  qualifiedIds: Set<string>;
  bestThirdIds: Set<string>;
  eliminatedPlayers: LoadedPlayer[];
  maxGroupRound: number;
  allGroupMatchesFinished: boolean;
}

/**
 * Charge l'état complet d'un tournoi (poules, classements calculés, matchs,
 * parties, arbre final et joueurs éliminés).
 */
export async function loadTournamentOverview(
  tournamentId: string
): Promise<TournamentOverview | null> {
  const db = requireDb();

  const [tournament] = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);

  if (!tournament) return null;

  const [playerRows, groupRows, matchRows, pauseRows, tempoRows] = await Promise.all([
    db
      .select({
        id: players.id,
        displayName: players.displayName,
        lichessUsername: players.lichessUsername,
        lichessUsernameDisplay: players.lichessUsernameDisplay,
        groupId: players.groupId,
      })
      .from(players)
      .where(eq(players.tournamentId, tournamentId))
      .orderBy(asc(players.createdAt)),
    db
      .select({ id: groups.id, name: groups.name })
      .from(groups)
      .where(eq(groups.tournamentId, tournamentId))
      .orderBy(asc(groups.name)),
    db
      .select()
      .from(matches)
      .where(eq(matches.tournamentId, tournamentId))
      .orderBy(asc(matches.round), asc(matches.bracketSlot), asc(matches.createdAt)),
    db
      .select({ key: syncStates.key })
      .from(syncStates)
      .where(eq(syncStates.key, `pause:${tournamentId}`))
      .limit(1),
    db
      .select({ key: syncStates.key, lockedUntil: syncStates.lockedUntil })
      .from(syncStates)
      .where(like(syncStates.key, `${getTempoPrefix(tournamentId)}%`)),
  ]);
  const isPaused = pauseRows.length > 0;

  const now = new Date();
  let tempo: LoadedTempo | null = null;
  for (const row of tempoRows) {
    if (!row.lockedUntil || row.lockedUntil.getTime() <= now.getTime()) continue;
    const parsed = parseTempoKey(row.key);
    if (!parsed) continue;
    const description = describeTempoSignature(parsed.signature);
    if (!description) continue;
    tempo = {
      signature: parsed.signature,
      kind: description.kind,
      message: description.message,
      resumeAtIso: row.lockedUntil.toISOString(),
      serverNowIso: now.toISOString(),
    };
    break;
  }

  const matchIds = matchRows.map((m) => m.id);
  const gameRows =
    matchIds.length > 0
      ? await db
          .select()
          .from(games)
          .where(inArray(games.matchId, matchIds))
          .orderBy(asc(games.gameNumber))
      : [];

  const createdGameKeys = gameRows
    .filter((g) => g.status === "creee")
    .flatMap((g) => getNoShowKeysForGame(g.id));

  const noShowRows =
    createdGameKeys.length > 0 && !isPaused
      ? await db
          .select({ key: syncStates.key, lockedUntil: syncStates.lockedUntil })
          .from(syncStates)
          .where(inArray(syncStates.key, createdGameKeys))
      : [];

  const noShowByGameId = new Map<string, LoadedGameNoShow>();
  for (const row of noShowRows) {
    const parsed = parseNoShowKey(row.key);
    if (!parsed || !row.lockedUntil) continue;
    noShowByGameId.set(parsed.gameId, {
      absentSide: parsed.absentSide,
      deadlineIso: row.lockedUntil.toISOString(),
    });
  }

  const gamesByMatch = new Map<string, LoadedGame[]>();
  for (const g of gameRows) {
    const list = gamesByMatch.get(g.matchId) ?? [];
    list.push({
      id: g.id,
      matchId: g.matchId,
      gameNumber: g.gameNumber,
      isArmageddon: g.isArmageddon,
      whitePlayerId: g.whitePlayerId,
      blackPlayerId: g.blackPlayerId,
      lichessGameId: g.lichessGameId,
      lichessUrl: g.lichessUrl,
      lichessStatus: g.lichessStatus,
      status: g.status,
      result: g.result,
      expiresAt: g.expiresAt,
      updatedAt: g.updatedAt,
      noShow: noShowByGameId.get(g.id) ?? null,
    });
    gamesByMatch.set(g.matchId, list);
  }

  const loadedMatches: LoadedMatch[] = matchRows.map((m) => {
    const matchGames = gamesByMatch.get(m.id) ?? [];
    const series =
      m.phase !== "poule" && m.playerAId && m.playerBId
        ? evaluateSeries(matchGames, m.playerAId, m.playerBId)
        : null;
    return {
      id: m.id,
      tournamentId: m.tournamentId,
      phase: m.phase,
      groupId: m.groupId,
      round: m.round,
      bracketSlot: m.bracketSlot,
      playerAId: m.playerAId,
      playerBId: m.playerBId,
      status: m.status,
      winnerId: m.winnerId,
      nextMatchId: m.nextMatchId,
      nextMatchSlot: m.nextMatchSlot,
      games: matchGames,
      series,
    };
  });

  const groupMatches = loadedMatches.filter((m) => m.phase === "poule");
  const knockoutMatches = loadedMatches.filter((m) => m.phase !== "poule");
  const maxGroupRound = groupMatches.reduce(
    (max, m) => Math.max(max, m.round),
    0
  );
  const allGroupMatchesFinished =
    groupMatches.length > 0 &&
    groupMatches.every((m) => m.status === "termine" || m.status === "annule");

  const playerMap = new Map(playerRows.map((p) => [p.id, p]));

  const groupOverviews: LoadedGroupOverview[] = groupRows.map((group) => {
    const members = playerRows.filter((p) => p.groupId === group.id);
    const gMatches = groupMatches.filter((m) => m.groupId === group.id);
    const finishedGames: FinishedGroupGame[] = [];

    for (const match of gMatches) {
      const game = match.games.find(
        (g) => g.status === "terminee" && g.result !== null
      );
      if (game && game.result) {
        finishedGames.push({
          whitePlayerId: game.whitePlayerId,
          blackPlayerId: game.blackPlayerId,
          result: game.result,
        });
      }
    }

    const standings = computeGroupStandings(
      members.map((m) => ({
        id: m.id,
        displayName: m.displayName,
        lichessUsernameDisplay: m.lichessUsernameDisplay,
        groupId: group.id,
      })),
      finishedGames,
      group.name
    );

    const isComplete =
      gMatches.length > 0 &&
      gMatches.every((m) => m.status === "termine" || m.status === "annule");

    return {
      id: group.id,
      name: group.name,
      players: members,
      standings,
      matches: gMatches,
      isComplete,
    };
  });

  const plan =
    groupRows.length > 0
      ? computeBracketPlan(
          playerRows.length,
          groupRows.length,
          tournament.qualifiersPerGroup
        )
      : null;

  const bestThirds =
    plan && plan.bestExtraNeeded > 0
      ? rankBestThirds(
          groupOverviews.map((g) => g.standings),
          tournament.qualifiersPerGroup
        )
      : [];

  const qualifiedIds = new Set<string>();
  const bestThirdIds = new Set<string>();
  for (const g of groupOverviews) {
    for (let i = 0; i < tournament.qualifiersPerGroup; i += 1) {
      const row = g.standings[i];
      if (row) qualifiedIds.add(row.playerId);
    }
  }
  if (plan && plan.bestExtraNeeded > 0) {
    for (const row of bestThirds.slice(0, plan.bestExtraNeeded)) {
      qualifiedIds.add(row.playerId);
      bestThirdIds.add(row.playerId);
    }
  }

  // Joueurs éliminés :
  // - si phase finale démarrée : tous ceux qui ont perdu un match de phase finale
  //   + ceux qui ne se sont pas qualifiés des poules.
  const eliminatedSet = new Set<string>();
  if (knockoutMatches.length > 0) {
    const knockoutParticipants = new Set<string>();
    for (const km of knockoutMatches) {
      if (km.playerAId) knockoutParticipants.add(km.playerAId);
      if (km.playerBId) knockoutParticipants.add(km.playerBId);
      if (km.status === "termine" && km.winnerId) {
        if (km.playerAId && km.playerAId !== km.winnerId) {
          eliminatedSet.add(km.playerAId);
        }
        if (km.playerBId && km.playerBId !== km.winnerId) {
          eliminatedSet.add(km.playerBId);
        }
      }
    }
    for (const p of playerRows) {
      if (!knockoutParticipants.has(p.id) && !qualifiedIds.has(p.id)) {
        eliminatedSet.add(p.id);
      }
    }
  }

  const eliminatedPlayers = playerRows.filter((p) => eliminatedSet.has(p.id));

  const forfeitedGames: ForfeitedGameSummary[] = [];
  for (const m of loadedMatches) {
    for (const g of m.games) {
      if (g.status !== "terminee" || g.lichessStatus !== "forfeit") continue;
      if (g.result !== "white" && g.result !== "black") continue;

      const winnerId = g.result === "white" ? g.whitePlayerId : g.blackPlayerId;
      const loserId = g.result === "white" ? g.blackPlayerId : g.whitePlayerId;
      const winner = playerMap.get(winnerId);
      const loser = playerMap.get(loserId);
      if (!winner || !loser) continue;

      const matchLabel =
        m.phase === "poule"
          ? `Phase des poules — Match n°${m.round}`
          : `${PHASE_LABELS[m.phase] ?? m.phase} — ${
              g.isArmageddon ? "Armageddon" : `Partie ${g.gameNumber}`
            }`;

      forfeitedGames.push({
        gameId: g.id,
        matchId: m.id,
        matchLabel,
        winnerId: winner.id,
        winnerName: winner.displayName,
        winnerUsername: winner.lichessUsernameDisplay,
        loserId: loser.id,
        loserName: loser.displayName,
        loserUsername: loser.lichessUsernameDisplay,
        updatedAtIso: g.updatedAt.toISOString(),
      });
    }
  }

  return {
    tournament,
    isPaused,
    tempo,
    serverNowIso: now.toISOString(),
    players: playerRows,
    playerMap,
    groups: groupOverviews,
    groupMatches,
    knockoutMatches,
    forfeitedGames,
    bestThirds,
    qualifiedIds,
    bestThirdIds,
    eliminatedPlayers,
    maxGroupRound,
    allGroupMatchesFinished,
  };
}
