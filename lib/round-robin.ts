/**
 * Génération du calendrier round-robin (méthode du cercle) avec alternance
 * équilibrée des couleurs Blancs / Noirs.
 */

export interface RoundRobinPairing<T extends { id: string }> {
  round: number; // 1-indexed
  white: T;
  black: T;
}

export interface RoundRobinSchedule<T extends { id: string }> {
  totalRounds: number;
  rounds: Array<{
    round: number;
    pairings: RoundRobinPairing<T>[];
    bye: T | null;
  }>;
}

/**
 * Génère un calendrier round-robin complet pour une poule.
 * Chaque joueur affronte tous les autres exactement une fois.
 * Si le nombre de joueurs est impair, un joueur se repose à chaque journée.
 */
export function generateRoundRobinSchedule<T extends { id: string }>(
  players: readonly T[]
): RoundRobinSchedule<T> {
  if (players.length < 2) {
    return { totalRounds: 0, rounds: [] };
  }

  const slots: Array<T | null> = [...players];
  const hasBye = slots.length % 2 === 1;
  if (hasBye) {
    slots.push(null);
  }

  const n = slots.length;
  const totalRounds = n - 1;
  const half = n / 2;

  const whiteCount = new Map<string, number>();
  for (const player of players) {
    whiteCount.set(player.id, 0);
  }

  const rotating = [...slots];
  const rounds: RoundRobinSchedule<T>["rounds"] = [];

  for (let roundIndex = 0; roundIndex < totalRounds; roundIndex += 1) {
    const pairings: RoundRobinPairing<T>[] = [];
    let bye: T | null = null;

    for (let i = 0; i < half; i += 1) {
      const p1 = rotating[i]!;
      const p2 = rotating[n - 1 - i]!;

      if (p1 === null && p2 === null) continue;
      if (p1 === null) {
        bye = p2;
        continue;
      }
      if (p2 === null) {
        bye = p1;
        continue;
      }

      const w1 = whiteCount.get(p1.id) ?? 0;
      const w2 = whiteCount.get(p2.id) ?? 0;

      let white: T;
      let black: T;
      if (w1 < w2) {
        white = p1;
        black = p2;
      } else if (w2 < w1) {
        white = p2;
        black = p1;
      } else if ((roundIndex + i) % 2 === 0) {
        white = p1;
        black = p2;
      } else {
        white = p2;
        black = p1;
      }

      whiteCount.set(white.id, (whiteCount.get(white.id) ?? 0) + 1);
      pairings.push({ round: roundIndex + 1, white, black });
    }

    rounds.push({ round: roundIndex + 1, pairings, bye });

    // Rotation circulaire en gardant l'élément 0 fixe.
    const last = rotating.pop()!;
    rotating.splice(1, 0, last);
  }

  return { totalRounds, rounds };
}
