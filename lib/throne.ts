import crypto from "node:crypto";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  challengerPlayers,
  games,
  matches,
  players,
  throneDuelGames,
  throneDuels,
  tournaments,
} from "@/db/schema";
import { DUEL_REGULAR_GAMES, evaluateSeries } from "./series";

export interface ReigningKingInfo {
  displayName: string;
  lichessUsername: string; // normalisé en minuscules
  lichessUsernameDisplay: string;
  crownedAt: Date;
  originType: "tournament" | "duel";
  originId: string;
  originName: string;
  defensesCount: number;
  sourceTournamentId: string | null;
}

export interface ThroneHistoryEntry {
  eventId: string;
  eventType: "tournament" | "duel";
  eventName: string;
  eventUrl: string;
  crownedAt: Date;
  kingDisplayName: string;
  kingLichessDisplay: string;
  opponentDisplayName: string | null;
  scoreLabel: string | null;
  outcomeLabel: string;
  defensesCountAtEvent: number;
}

export interface ThroneEventInput {
  id: string;
  type: "tournament" | "duel";
  name: string;
  eventUrl: string;
  date: Date;
  sourceTournamentId: string | null;
  winnerDisplayName: string;
  winnerLichessUsername: string;
  winnerLichessDisplay: string;
  winnerSide?: "king" | "challenger";
  opponentDisplayName: string | null;
  scoreLabel: string | null;
}

export interface ThroneResolution {
  currentKing: ReigningKingInfo | null;
  history: ThroneHistoryEntry[];
}

/**
 * Calcule le Roi en titre et la chronologie complète du Trône à partir
 * des événements terminés (Tournois du Roi + Duels pour le Trône).
 * Logique pure testable unitairement.
 */
export function resolveThroneFromEvents(
  events: readonly ThroneEventInput[]
): ThroneResolution {
  if (events.length === 0) {
    return { currentKing: null, history: [] };
  }

  const chronological = [...events].sort(
    (a, b) => a.date.getTime() - b.date.getTime()
  );

  const state: { king: ReigningKingInfo | null } = { king: null };
  const history: ThroneHistoryEntry[] = [];

  for (const ev of chronological) {
    const prevKing = state.king;
    const isDefense =
      ev.type === "duel" &&
      ev.winnerSide === "king" &&
      prevKing !== null &&
      prevKing.lichessUsername === ev.winnerLichessUsername.toLowerCase();

    if (isDefense && prevKing) {
      const nextDefenses: number = prevKing.defensesCount + 1;
      state.king = {
        ...prevKing,
        defensesCount: nextDefenses,
      };
      history.push({
        eventId: ev.id,
        eventType: "duel",
        eventName: ev.name,
        eventUrl: ev.eventUrl,
        crownedAt: ev.date,
        kingDisplayName: prevKing.displayName,
        kingLichessDisplay: prevKing.lichessUsernameDisplay,
        opponentDisplayName: ev.opponentDisplayName,
        scoreLabel: ev.scoreLabel,
        outcomeLabel: `Trône défendu (${nextDefenses}e défense)`,
        defensesCountAtEvent: nextDefenses,
      });
      continue;
    }

    state.king = {
      displayName: ev.winnerDisplayName,
      lichessUsername: ev.winnerLichessUsername.toLowerCase(),
      lichessUsernameDisplay: ev.winnerLichessDisplay,
      crownedAt: ev.date,
      originType: ev.type,
      originId: ev.id,
      originName: ev.name,
      defensesCount: 0,
      sourceTournamentId: ev.sourceTournamentId,
    };

    history.push({
      eventId: ev.id,
      eventType: ev.type,
      eventName: ev.name,
      eventUrl: ev.eventUrl,
      crownedAt: ev.date,
      kingDisplayName: ev.winnerDisplayName,
      kingLichessDisplay: ev.winnerLichessDisplay,
      opponentDisplayName: ev.opponentDisplayName,
      scoreLabel: ev.scoreLabel,
      outcomeLabel:
        ev.type === "duel"
          ? "Nouveau Roi (Challenger victorieux)"
          : "Couronné au Tournoi du Roi",
      defensesCountAtEvent: 0,
    });
  }

  return {
    currentKing: state.king,
    history: [...history].reverse(),
  };
}

function formatScore(score: number): string {
  return Number.isInteger(score)
    ? String(score)
    : score.toFixed(1).replace(".", ",");
}

/**
 * Charge depuis PostgreSQL l'historique complet du Trône et le Roi en titre actuel.
 */
export async function loadThroneState(): Promise<ThroneResolution> {
  const db = getDb();
  if (!db) {
    return { currentKing: null, history: [] };
  }

  const [finishedTournaments, finishedDuels] = await Promise.all([
    db
      .select({
        id: tournaments.id,
        name: tournaments.name,
        updatedAt: tournaments.updatedAt,
      })
      .from(tournaments)
      .where(eq(tournaments.status, "termine"))
      .orderBy(desc(tournaments.updatedAt)),
    db
      .select()
      .from(throneDuels)
      .where(eq(throneDuels.status, "termine"))
      .orderBy(desc(throneDuels.crownedAt), desc(throneDuels.updatedAt)),
  ]);

  const events: ThroneEventInput[] = [];

  if (finishedTournaments.length > 0) {
    const tournamentIds = finishedTournaments.map((t) => t.id);
    const finalMatches = await db
      .select()
      .from(matches)
      .where(eq(matches.phase, "finale"));

    const finalsByTournament = new Map(
      finalMatches
        .filter((m) => tournamentIds.includes(m.tournamentId) && m.winnerId)
        .map((m) => [m.tournamentId, m])
    );

    const relevantMatchIds = Array.from(finalsByTournament.values()).map(
      (m) => m.id
    );

    const [playerRows, finalGames] = await Promise.all([
      db
        .select({
          id: players.id,
          displayName: players.displayName,
          lichessUsername: players.lichessUsername,
          lichessUsernameDisplay: players.lichessUsernameDisplay,
        })
        .from(players)
        .where(inArray(players.tournamentId, tournamentIds)),
      relevantMatchIds.length > 0
        ? db
            .select()
            .from(games)
            .where(inArray(games.matchId, relevantMatchIds))
        : Promise.resolve([]),
    ]);

    const playerMap = new Map(playerRows.map((p) => [p.id, p]));
    const gamesByMatch = new Map<string, typeof finalGames>();
    for (const g of finalGames) {
      const list = gamesByMatch.get(g.matchId) ?? [];
      list.push(g);
      gamesByMatch.set(g.matchId, list);
    }

    for (const t of finishedTournaments) {
      const finalMatch = finalsByTournament.get(t.id);
      if (!finalMatch || !finalMatch.winnerId) continue;

      const winner = playerMap.get(finalMatch.winnerId);
      if (!winner) continue;

      const finalistId =
        finalMatch.playerAId === finalMatch.winnerId
          ? finalMatch.playerBId
          : finalMatch.playerAId;
      const finalist = finalistId ? playerMap.get(finalistId) : null;

      let scoreLabel: string | null = null;
      if (finalMatch.playerAId && finalMatch.playerBId) {
        const evaluation = evaluateSeries(
          gamesByMatch.get(finalMatch.id) ?? [],
          finalMatch.playerAId,
          finalMatch.playerBId
        );
        const wScore =
          finalMatch.playerAId === finalMatch.winnerId
            ? evaluation.scoreA
            : evaluation.scoreB;
        const lScore =
          finalMatch.playerAId === finalMatch.winnerId
            ? evaluation.scoreB
            : evaluation.scoreA;
        scoreLabel = `${formatScore(wScore)} – ${formatScore(lScore)}${
          evaluation.decidedByArmageddon ? " (Armageddon)" : ""
        }`;
      }

      events.push({
        id: t.id,
        type: "tournament",
        name: t.name,
        eventUrl: `/t/${t.id}`,
        date: finalMatch.updatedAt ?? t.updatedAt,
        sourceTournamentId: t.id,
        winnerDisplayName: winner.displayName,
        winnerLichessUsername: winner.lichessUsername,
        winnerLichessDisplay: winner.lichessUsernameDisplay,
        opponentDisplayName: finalist?.displayName ?? null,
        scoreLabel,
      });
    }
  }

  if (finishedDuels.length > 0) {
    const duelIds = finishedDuels.map((d) => d.id);
    const duelGameRows = await db
      .select()
      .from(throneDuelGames)
      .where(inArray(throneDuelGames.duelId, duelIds));

    const gamesByDuel = new Map<string, typeof duelGameRows>();
    for (const g of duelGameRows) {
      const list = gamesByDuel.get(g.duelId) ?? [];
      list.push(g);
      gamesByDuel.set(g.duelId, list);
    }

    for (const d of finishedDuels) {
      if (
        !d.winnerDisplayName ||
        !d.winnerLichessUsername ||
        !d.winnerLichessUsernameDisplay
      ) {
        continue;
      }

      const evaluation = evaluateSeries(
        (gamesByDuel.get(d.id) ?? []).map((g) => ({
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

      const winnerSide =
        d.winnerSide === "king" || d.winnerSide === "challenger"
          ? d.winnerSide
          : undefined;

      const wScore =
        winnerSide === "king" ? evaluation.scoreA : evaluation.scoreB;
      const lScore =
        winnerSide === "king" ? evaluation.scoreB : evaluation.scoreA;

      const opponentDisplayName =
        winnerSide === "king"
          ? d.challengerDisplayName
          : d.kingDisplayName;

      events.push({
        id: d.id,
        type: "duel",
        name: d.title,
        eventUrl: `/duels/${d.id}`,
        date: d.crownedAt ?? d.updatedAt,
        sourceTournamentId: d.sourceTournamentId,
        winnerDisplayName: d.winnerDisplayName,
        winnerLichessUsername: d.winnerLichessUsername,
        winnerLichessDisplay: d.winnerLichessUsernameDisplay,
        winnerSide,
        opponentDisplayName,
        scoreLabel: `${formatScore(wScore)} – ${formatScore(lScore)}${
          evaluation.decidedByArmageddon ? " (Armageddon)" : ""
        }`,
      });
    }
  }

  return resolveThroneFromEvents(events);
}

/**
 * Retourne le Roi actuellement en titre (ou null si aucun tournoi/duel n'est terminé).
 */
export async function getCurrentReigningKing(): Promise<ReigningKingInfo | null> {
  const { currentKing } = await loadThroneState();
  return currentKing;
}

export interface SampleRegistrationPlayer {
  displayName: string;
  lichessUsernameDisplay: string;
}

/**
 * Sélectionne un joueur réel (hors Roi en titre) pour servir d'exemple
 * dans les formulaires d'inscription. Logique pure testable unitairement.
 */
export function pickSampleNonKingPlayer(
  candidates: readonly {
    displayName: string;
    lichessUsername: string;
    lichessUsernameDisplay: string;
  }[],
  excludedKingUsername: string | null,
  randomIntFn: (maxExclusive: number) => number = (max) => crypto.randomInt(max)
): SampleRegistrationPlayer | null {
  const excluded = excludedKingUsername?.trim().toLowerCase() ?? null;
  const seen = new Set<string>();
  const eligible: SampleRegistrationPlayer[] = [];

  for (const c of candidates) {
    const normalized = c.lichessUsername.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    if (excluded && normalized === excluded) continue;
    seen.add(normalized);
    eligible.push({
      displayName: c.displayName,
      lichessUsernameDisplay: c.lichessUsernameDisplay,
    });
  }

  if (eligible.length === 0) return null;
  const chosen = eligible[randomIntFn(eligible.length)]!;
  return chosen;
}

/**
 * Charge depuis PostgreSQL un joueur réel du club (hors Roi en titre)
 * pour illustrer les champs d'inscription.
 */
export async function getSampleNonKingPlayer(
  excludedKingUsername?: string | null
): Promise<SampleRegistrationPlayer | null> {
  const db = getDb();
  if (!db) return null;

  const kingUsername =
    excludedKingUsername !== undefined
      ? excludedKingUsername
      : (await getCurrentReigningKing())?.lichessUsername ?? null;

  const [tournamentRows, leagueRows] = await Promise.all([
    db
      .select({
        displayName: players.displayName,
        lichessUsername: players.lichessUsername,
        lichessUsernameDisplay: players.lichessUsernameDisplay,
      })
      .from(players)
      .orderBy(desc(players.createdAt))
      .limit(40),
    db
      .select({
        displayName: challengerPlayers.displayName,
        lichessUsername: challengerPlayers.lichessUsername,
        lichessUsernameDisplay: challengerPlayers.lichessUsernameDisplay,
      })
      .from(challengerPlayers)
      .orderBy(desc(challengerPlayers.createdAt))
      .limit(40),
  ]);

  return pickSampleNonKingPlayer([...leagueRows, ...tournamentRows], kingUsername);
}
