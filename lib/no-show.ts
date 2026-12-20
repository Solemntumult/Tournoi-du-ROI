/**
 * Logique pure de gestion du forfait automatique pour absence (no-show).
 * Si un joueur est hors ligne sur Lichess alors que son adversaire est en ligne
 * pendant au moins 5 minutes consécutives, le joueur absent est déclaré forfait.
 */

export const NO_SHOW_FORFEIT_MS = 5 * 60 * 1000;

export type AbsentSide = "white" | "black";

export function getNoShowKey(gameId: string, absentSide: AbsentSide): string {
  return `noshow:${gameId}:${absentSide}`;
}

export function getNoShowKeysForGame(gameId: string): [string, string] {
  return [getNoShowKey(gameId, "white"), getNoShowKey(gameId, "black")];
}

export function parseNoShowKey(
  key: string
): { gameId: string; absentSide: AbsentSide } | null {
  if (!key.startsWith("noshow:")) return null;
  const rest = key.slice("noshow:".length);
  const sep = rest.lastIndexOf(":");
  if (sep <= 0) return null;
  const gameId = rest.slice(0, sep);
  const side = rest.slice(sep + 1);
  if (side !== "white" && side !== "black") return null;
  return { gameId, absentSide: side };
}

export type NoShowDecision =
  | { action: "clear" }
  | { action: "start"; absentSide: AbsentSide; deadlineMs: number }
  | { action: "keep"; absentSide: AbsentSide; deadlineMs: number }
  | { action: "forfeit"; absentSide: AbsentSide; winnerSide: "white" | "black" };

/**
 * Détermine l'action à effectuer pour une partie créée (`creee`) en fonction
 * du statut en ligne des deux joueurs sur Lichess et d'un éventuel délai déjà actif.
 */
export function evaluateNoShow(params: {
  whiteOnline: boolean;
  blackOnline: boolean;
  existingAbsentSide: AbsentSide | null;
  existingDeadlineMs: number | null;
  nowMs: number;
  forfeitMs?: number;
}): NoShowDecision {
  const {
    whiteOnline,
    blackOnline,
    existingAbsentSide,
    existingDeadlineMs,
    nowMs,
    forfeitMs = NO_SHOW_FORFEIT_MS,
  } = params;

  // Les deux joueurs sont en ligne ou tous les deux hors ligne : pas de forfait auto.
  if (whiteOnline === blackOnline) {
    return { action: "clear" };
  }

  const absentSide: AbsentSide = whiteOnline ? "black" : "white";
  const winnerSide: "white" | "black" = absentSide === "white" ? "black" : "white";

  if (existingAbsentSide === absentSide && existingDeadlineMs !== null) {
    if (nowMs >= existingDeadlineMs) {
      return { action: "forfeit", absentSide, winnerSide };
    }
    return { action: "keep", absentSide, deadlineMs: existingDeadlineMs };
  }

  return {
    action: "start",
    absentSide,
    deadlineMs: nowMs + forfeitMs,
  };
}
