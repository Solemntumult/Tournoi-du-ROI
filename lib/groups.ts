import crypto from "node:crypto";
import { computeGroupSizes } from "./tournament-rules";

export interface GroupAssignment<T> {
  name: string;
  players: T[];
}

/**
 * Retourne le nom d'une poule à partir de son indice (0 -> "A", 1 -> "B", ...).
 */
export function getGroupName(index: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (index < alphabet.length) {
    return alphabet[index]!;
  }
  const first = alphabet[Math.floor(index / alphabet.length) - 1] ?? "Z";
  const second = alphabet[index % alphabet.length] ?? "A";
  return `${first}${second}`;
}

/**
 * Mélange de Fisher-Yates non biaisé (utilise crypto.randomInt par défaut).
 * Retourne une nouvelle copie du tableau sans muter l'entrée.
 */
export function shufflePlayers<T>(
  items: readonly T[],
  randomIntFn: (maxExclusive: number) => number = (max) => crypto.randomInt(max)
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomIntFn(i + 1);
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Répartit aléatoirement les joueurs dans G poules de tailles équilibrées
 * (différence maximale d'un joueur entre deux poules).
 */
export function drawGroups<T>(
  players: readonly T[],
  groupCount: number,
  randomIntFn?: (maxExclusive: number) => number
): GroupAssignment<T>[] {
  if (groupCount < 1) {
    throw new Error("Il faut au moins une poule.");
  }
  if (players.length < groupCount * 2) {
    throw new Error("Chaque poule doit contenir au moins 2 joueurs.");
  }

  const shuffled = shufflePlayers(players, randomIntFn);
  const sizes = computeGroupSizes(shuffled.length, groupCount);
  const result: GroupAssignment<T>[] = [];
  let cursor = 0;

  for (let g = 0; g < groupCount; g += 1) {
    const size = sizes[g]!;
    result.push({
      name: getGroupName(g),
      players: shuffled.slice(cursor, cursor + size),
    });
    cursor += size;
  }

  return result;
}
