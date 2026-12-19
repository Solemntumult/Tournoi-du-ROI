/**
 * Calcul du classement des poules et des meilleurs troisièmes.
 * Barème de poule : victoire = 3, nulle = 1, défaite = 0.
 * Ordre de départage :
 *   1. Points totaux
 *   2. Confrontation directe entre les joueurs à égalité (points puis victoires)
 *   3. Nombre de victoires
 *   4. Décision de l'organisateur (signalée par needsTiebreakDecision)
 */

export const GROUP_SCORING = {
  win: 3,
  draw: 1,
  loss: 0,
} as const;

export interface StandingPlayer {
  id: string;
  displayName: string;
  lichessUsernameDisplay: string;
  groupId: string;
}

export interface FinishedGroupGame {
  whitePlayerId: string;
  blackPlayerId: string;
  result: "white" | "black" | "draw";
}

export interface StandingRow {
  rank: number;
  playerId: string;
  displayName: string;
  lichessUsernameDisplay: string;
  groupId: string;
  groupName?: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  headToHeadPoints: number;
  needsTiebreakDecision: boolean;
}

function computeHeadToHead(
  tiedIds: Set<string>,
  games: readonly FinishedGroupGame[]
): Map<string, { points: number; wins: number }> {
  const stats = new Map<string, { points: number; wins: number }>();
  for (const id of tiedIds) {
    stats.set(id, { points: 0, wins: 0 });
  }

  for (const game of games) {
    if (!tiedIds.has(game.whitePlayerId) || !tiedIds.has(game.blackPlayerId)) {
      continue;
    }
    const white = stats.get(game.whitePlayerId)!;
    const black = stats.get(game.blackPlayerId)!;

    if (game.result === "white") {
      white.points += GROUP_SCORING.win;
      white.wins += 1;
      black.points += GROUP_SCORING.loss;
    } else if (game.result === "black") {
      black.points += GROUP_SCORING.win;
      black.wins += 1;
      white.points += GROUP_SCORING.loss;
    } else {
      white.points += GROUP_SCORING.draw;
      black.points += GROUP_SCORING.draw;
    }
  }

  return stats;
}

/**
 * Calcule le classement complet d'une seule poule à partir des parties terminées.
 */
export function computeGroupStandings(
  players: readonly StandingPlayer[],
  games: readonly FinishedGroupGame[],
  groupName?: string
): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const player of players) {
    rows.set(player.id, {
      rank: 1,
      playerId: player.id,
      displayName: player.displayName,
      lichessUsernameDisplay: player.lichessUsernameDisplay,
      groupId: player.groupId,
      groupName,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      points: 0,
      headToHeadPoints: 0,
      needsTiebreakDecision: false,
    });
  }

  for (const game of games) {
    const white = rows.get(game.whitePlayerId);
    const black = rows.get(game.blackPlayerId);
    if (!white || !black) continue;

    white.played += 1;
    black.played += 1;

    if (game.result === "white") {
      white.wins += 1;
      white.points += GROUP_SCORING.win;
      black.losses += 1;
      black.points += GROUP_SCORING.loss;
    } else if (game.result === "black") {
      black.wins += 1;
      black.points += GROUP_SCORING.win;
      white.losses += 1;
      white.points += GROUP_SCORING.loss;
    } else {
      white.draws += 1;
      black.draws += 1;
      white.points += GROUP_SCORING.draw;
      black.points += GROUP_SCORING.draw;
    }
  }

  // Regrouper par points pour appliquer la confrontation directe uniquement entre ex-aequo.
  const byPoints = new Map<number, StandingRow[]>();
  for (const row of rows.values()) {
    const bucket = byPoints.get(row.points) ?? [];
    bucket.push(row);
    byPoints.set(row.points, bucket);
  }

  const orderedPoints = Array.from(byPoints.keys()).sort((a, b) => b - a);
  const sorted: StandingRow[] = [];

  for (const pts of orderedPoints) {
    const bucket = byPoints.get(pts)!;
    if (bucket.length === 1) {
      sorted.push(bucket[0]!);
      continue;
    }

    const tiedIds = new Set(bucket.map((r) => r.playerId));
    const h2h = computeHeadToHead(tiedIds, games);

    for (const row of bucket) {
      row.headToHeadPoints = h2h.get(row.playerId)?.points ?? 0;
    }

    bucket.sort((a, b) => {
      const ha = h2h.get(a.playerId) ?? { points: 0, wins: 0 };
      const hb = h2h.get(b.playerId) ?? { points: 0, wins: 0 };
      if (hb.points !== ha.points) return hb.points - ha.points;
      if (hb.wins !== ha.wins) return hb.wins - ha.wins;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return a.displayName.localeCompare(b.displayName, "fr");
    });

    // Détecte toute égalité parfaite non départagée (nécessite décision organisateur).
    for (let i = 0; i < bucket.length - 1; i += 1) {
      const curr = bucket[i]!;
      const next = bucket[i + 1]!;
      const hc = h2h.get(curr.playerId) ?? { points: 0, wins: 0 };
      const hn = h2h.get(next.playerId) ?? { points: 0, wins: 0 };
      if (
        hc.points === hn.points &&
        hc.wins === hn.wins &&
        curr.wins === next.wins
      ) {
        curr.needsTiebreakDecision = true;
        next.needsTiebreakDecision = true;
      }
    }

    sorted.push(...bucket);
  }

  return sorted.map((row, index) => ({ ...row, rank: index + 1 }));
}

/**
 * Classe les meilleurs (Q+1)-ièmes (ex. meilleurs troisièmes quand Q = 2).
 * Utilise les points par match pour rester équitable si les poules ont des
 * tailles différentes, puis les points, les victoires et les nulles.
 */
export function rankBestThirds(
  standingsByGroup: readonly StandingRow[][],
  qualifiersPerGroup: number
): StandingRow[] {
  const candidates: StandingRow[] = [];
  for (const standings of standingsByGroup) {
    const candidate = standings[qualifiersPerGroup];
    if (candidate) {
      candidates.push({ ...candidate });
    }
  }

  candidates.sort((a, b) => {
    const ppgA = a.played > 0 ? a.points / a.played : 0;
    const ppgB = b.played > 0 ? b.points / b.played : 0;
    if (Math.abs(ppgB - ppgA) > 1e-9) return ppgB - ppgA;
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.draws !== a.draws) return b.draws - a.draws;
    return a.displayName.localeCompare(b.displayName, "fr");
  });

  return candidates;
}

/**
 * Indique si une égalité non départagée (points, confrontation directe et
 * nombre de victoires identiques) affecte directement la limite de qualification
 * d'une poule (entre la Q-ième et la (Q+1)-ième place) ou des meilleurs 3e.
 */
export function hasBlockingQualificationTie(
  standingsByGroup: readonly StandingRow[][],
  qualifiersPerGroup: number,
  bestThirdsNeeded: number
): boolean {
  for (const standings of standingsByGroup) {
    if (standings.length <= qualifiersPerGroup) continue;
    const lastQualified = standings[qualifiersPerGroup - 1];
    const firstOut = standings[qualifiersPerGroup];
    if (
      lastQualified &&
      firstOut &&
      lastQualified.points === firstOut.points &&
      lastQualified.needsTiebreakDecision &&
      firstOut.needsTiebreakDecision
    ) {
      return true;
    }
  }

  if (bestThirdsNeeded > 0) {
    const thirds = rankBestThirds(standingsByGroup, qualifiersPerGroup);
    if (thirds.length > bestThirdsNeeded) {
      const lastIn = thirds[bestThirdsNeeded - 1];
      const firstOut = thirds[bestThirdsNeeded];
      if (
        lastIn &&
        firstOut &&
        lastIn.played > 0 &&
        firstOut.played > 0 &&
        Math.abs(lastIn.points / lastIn.played - firstOut.points / firstOut.played) <
          1e-9 &&
        lastIn.points === firstOut.points &&
        lastIn.wins === firstOut.wins &&
        lastIn.draws === firstOut.draws
      ) {
        return true;
      }
    }
  }

  return false;
}
