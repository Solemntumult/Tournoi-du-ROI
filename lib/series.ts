import crypto from "node:crypto";

/**
 * Barème d'une confrontation de phase finale (série de 3 parties) :
 * - victoire : 1 point
 * - nulle : 0,5 point
 * - défaite : 0 point
 *
 * En cas d'égalité après 3 parties : Armageddon blitz.
 * Règle appliquée : en cas de nulle à l'Armageddon, les Noirs gagnent.
 */
export const KNOCKOUT_SCORING = {
  win: 1,
  draw: 0.5,
  loss: 0,
} as const;

export const SERIES_REGULAR_GAMES = 3;
export const DUEL_REGULAR_GAMES = 6;

export interface SeriesGameRecord {
  gameNumber: number; // 1..N (ou N+1 pour Armageddon)
  isArmageddon: boolean;
  whitePlayerId: string;
  blackPlayerId: string;
  status: "a_creer" | "creee" | "en_cours" | "terminee" | "annulee" | "expiree";
  result: "white" | "black" | "draw" | null;
}

export type SeriesNextAction =
  | "wait"
  | "create_game_1"
  | "create_game_2"
  | "create_game_3"
  | "create_next_game"
  | "create_armageddon"
  | "complete";

export interface SeriesEvaluation {
  scoreA: number;
  scoreB: number;
  playedRegular: number;
  remainingRegular: number;
  nextGameNumber: number | null;
  armageddonPlayed: boolean;
  decidedByArmageddon: boolean;
  isComplete: boolean;
  winnerId: string | null;
  loserId: string | null;
  nextAction: SeriesNextAction;
}

/**
 * Détermine les couleurs d'une partie régulière (1, 2 ou 3) :
 * parties 1 et 3 : A Blancs / B Noirs ; partie 2 : B Blancs / A Noirs.
 */
export function getSeriesGameColors(
  playerAId: string,
  playerBId: string,
  gameNumber: number
): { whitePlayerId: string; blackPlayerId: string } {
  if (gameNumber % 2 === 1) {
    return { whitePlayerId: playerAId, blackPlayerId: playerBId };
  }
  return { whitePlayerId: playerBId, blackPlayerId: playerAId };
}

/**
 * Tire au sort les couleurs de la partie Armageddon côté serveur.
 */
export function drawArmageddonColors(
  playerAId: string,
  playerBId: string,
  randomIntFn: (maxExclusive: number) => number = (max) => crypto.randomInt(max)
): { whitePlayerId: string; blackPlayerId: string } {
  if (randomIntFn(2) === 0) {
    return { whitePlayerId: playerAId, blackPlayerId: playerBId };
  }
  return { whitePlayerId: playerBId, blackPlayerId: playerAId };
}

/**
 * Calcule le vainqueur d'une partie Armageddon terminée.
 * En cas de nulle, les Noirs gagnent.
 */
export function resolveArmageddonWinner(
  whitePlayerId: string,
  blackPlayerId: string,
  result: "white" | "black" | "draw"
): string {
  if (result === "white") return whitePlayerId;
  return blackPlayerId; // black ou draw => victoire des Noirs
}

/**
 * Évalue l'état complet d'une série (3 parties en phase finale, ou 6 parties en Duel pour le Trône)
 * et détermine la prochaine action.
 */
export function evaluateSeries(
  games: readonly SeriesGameRecord[],
  playerAId: string,
  playerBId: string,
  regularGamesCount: number = SERIES_REGULAR_GAMES
): SeriesEvaluation {
  const ordered = [...games].sort((a, b) => a.gameNumber - b.gameNumber);

  let scoreA = 0;
  let scoreB = 0;
  let playedRegular = 0;

  const regularGames = ordered.filter((g) => !g.isArmageddon);
  const armageddonGame = ordered.find((g) => g.isArmageddon) ?? null;

  for (const game of regularGames) {
    if (game.status !== "terminee" || !game.result) continue;
    playedRegular += 1;

    if (game.result === "white") {
      if (game.whitePlayerId === playerAId) scoreA += KNOCKOUT_SCORING.win;
      else if (game.whitePlayerId === playerBId) scoreB += KNOCKOUT_SCORING.win;
    } else if (game.result === "black") {
      if (game.blackPlayerId === playerAId) scoreA += KNOCKOUT_SCORING.win;
      else if (game.blackPlayerId === playerBId) scoreB += KNOCKOUT_SCORING.win;
    } else {
      scoreA += KNOCKOUT_SCORING.draw;
      scoreB += KNOCKOUT_SCORING.draw;
    }
  }

  const remainingRegular = Math.max(0, regularGamesCount - playedRegular);

  // Arrêt anticipé dès qu'un joueur ne peut plus être rattrapé.
  const maxPossibleA = scoreA + remainingRegular * KNOCKOUT_SCORING.win;
  const maxPossibleB = scoreB + remainingRegular * KNOCKOUT_SCORING.win;

  if (scoreA > maxPossibleB) {
    return {
      scoreA,
      scoreB,
      playedRegular,
      remainingRegular,
      nextGameNumber: null,
      armageddonPlayed: false,
      decidedByArmageddon: false,
      isComplete: true,
      winnerId: playerAId,
      loserId: playerBId,
      nextAction: "complete",
    };
  }

  if (scoreB > maxPossibleA) {
    return {
      scoreA,
      scoreB,
      playedRegular,
      remainingRegular,
      nextGameNumber: null,
      armageddonPlayed: false,
      decidedByArmageddon: false,
      isComplete: true,
      winnerId: playerBId,
      loserId: playerAId,
      nextAction: "complete",
    };
  }

  // Si une partie est encore active (créée ou en cours), on attend qu'elle se termine.
  const hasActiveGame = ordered.some(
    (g) => g.status === "creee" || g.status === "en_cours"
  );
  if (hasActiveGame) {
    return {
      scoreA,
      scoreB,
      playedRegular,
      remainingRegular,
      nextGameNumber: null,
      armageddonPlayed: armageddonGame?.status === "terminee",
      decidedByArmageddon: false,
      isComplete: false,
      winnerId: null,
      loserId: null,
      nextAction: "wait",
    };
  }

  // Après N parties régulières : vainqueur au score ou Armageddon si égalité.
  if (playedRegular >= regularGamesCount) {
    if (scoreA > scoreB) {
      return {
        scoreA,
        scoreB,
        playedRegular,
        remainingRegular: 0,
        nextGameNumber: null,
        armageddonPlayed: false,
        decidedByArmageddon: false,
        isComplete: true,
        winnerId: playerAId,
        loserId: playerBId,
        nextAction: "complete",
      };
    }
    if (scoreB > scoreA) {
      return {
        scoreA,
        scoreB,
        playedRegular,
        remainingRegular: 0,
        nextGameNumber: null,
        armageddonPlayed: false,
        decidedByArmageddon: false,
        isComplete: true,
        winnerId: playerBId,
        loserId: playerAId,
        nextAction: "complete",
      };
    }

    // Égalité après N parties → Armageddon.
    if (armageddonGame && armageddonGame.status === "terminee" && armageddonGame.result) {
      const winnerId = resolveArmageddonWinner(
        armageddonGame.whitePlayerId,
        armageddonGame.blackPlayerId,
        armageddonGame.result
      );
      const loserId = winnerId === playerAId ? playerBId : playerAId;
      return {
        scoreA,
        scoreB,
        playedRegular,
        remainingRegular: 0,
        nextGameNumber: null,
        armageddonPlayed: true,
        decidedByArmageddon: true,
        isComplete: true,
        winnerId,
        loserId,
        nextAction: "complete",
      };
    }

    return {
      scoreA,
      scoreB,
      playedRegular,
      remainingRegular: 0,
      nextGameNumber: regularGamesCount + 1,
      armageddonPlayed: false,
      decidedByArmageddon: false,
      isComplete: false,
      winnerId: null,
      loserId: null,
      nextAction: "create_armageddon",
    };
  }

  // Prochaine partie régulière à créer (1..N).
  const nextRegularNumber = playedRegular + 1;
  const nextAction: SeriesNextAction =
    nextRegularNumber === 1
      ? "create_game_1"
      : nextRegularNumber === 2
        ? "create_game_2"
        : nextRegularNumber === 3
          ? "create_game_3"
          : "create_next_game";

  return {
    scoreA,
    scoreB,
    playedRegular,
    remainingRegular,
    nextGameNumber: nextRegularNumber,
    armageddonPlayed: false,
    decidedByArmageddon: false,
    isComplete: false,
    winnerId: null,
    loserId: null,
    nextAction,
  };
}

/**
 * Détermine si un créneau de partie de phase finale (`gameNumber`) peut être
 * créé ou réutilisé après une reprise de tournoi (défi expiré remis en `a_creer`).
 * - `null` : aucune ligne n'existe, il faut insérer une nouvelle partie.
 * - `T` : une ligne `a_creer` existe, il faut la mettre à jour avec le nouveau défi.
 * - `undefined` : le créneau est déjà occupé par une partie créée/en cours/terminée/annulée/expirée.
 */
export function resolveKnockoutGameSlot<
  T extends Pick<SeriesGameRecord, "gameNumber" | "status">,
>(matchGames: readonly T[], nextGameNumber: number): T | null | undefined {
  const existing = matchGames.find((g) => g.gameNumber === nextGameNumber);
  if (!existing) return null;
  if (existing.status === "a_creer") return existing;
  return undefined;
}
