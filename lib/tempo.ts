import { PHASE_LABELS } from "./bracket";
import { evaluateSeries, type SeriesGameRecord } from "./series";

/**
 * Logique pure des temps de repos entre les étapes du tournoi.
 *
 * Règles (globales au tournoi) :
 * - entre deux journées de poules : 2 min 30
 * - fin des poules -> phase finale : 5 min
 * - entre deux parties d'une même confrontation de phase finale : 1 min
 * - entre deux tours de la phase finale : 2 min 30
 * - Armageddon : aucune pause (créé dès que la partie 3 est terminée)
 */

export const TEMPO_GROUP_BETWEEN_ROUNDS_MS = 2 * 60 * 1000 + 30 * 1000; // 2 min 30
export const TEMPO_GROUPS_TO_KNOCKOUT_MS = 5 * 60 * 1000; // 5 min
export const TEMPO_KNOCKOUT_BETWEEN_GAMES_MS = 60 * 1000; // 1 min
export const TEMPO_KNOCKOUT_BETWEEN_ROUNDS_MS = 2 * 60 * 1000 + 30 * 1000; // 2 min 30

export type TempoKind =
  | "group_between_rounds"
  | "groups_to_knockout"
  | "knockout_between_games"
  | "knockout_between_rounds";

export interface TempoPlan {
  signature: string;
  kind: TempoKind;
  durationMs: number;
}

export type TempoMatchPhase =
  | "poule"
  | "seizieme"
  | "huitieme"
  | "quart"
  | "demi"
  | "finale"
  | "armageddon";

export interface TempoMatchInput {
  id: string;
  phase: TempoMatchPhase;
  round: number;
  status: "a_jouer" | "en_cours" | "termine" | "annule";
  playerAId: string | null;
  playerBId: string | null;
  games: SeriesGameRecord[];
}

export interface TempoInput {
  tournamentStatus: "inscriptions" | "poules" | "phase_finale" | "termine";
  currentGroupRound: number;
  matches: readonly TempoMatchInput[];
}

const KNOCKOUT_ROUND_ORDER: readonly Exclude<TempoMatchPhase, "poule" | "armageddon">[] = [
  "seizieme",
  "huitieme",
  "quart",
  "demi",
  "finale",
];

function isMatchDone(status: TempoMatchInput["status"]): boolean {
  return status === "termine" || status === "annule";
}

function computeGroupTempoPlan(input: TempoInput): TempoPlan | null {
  const { matches, currentGroupRound } = input;
  const groupMatches = matches.filter((m) => m.phase === "poule");
  if (groupMatches.length === 0) return null;

  const maxRound = groupMatches.reduce((m, r) => Math.max(m, r.round), 0);
  if (maxRound === 0) return null;

  const allGroupDone = groupMatches.every((m) => isMatchDone(m.status));
  const hasKnockout = matches.some(
    (m) => m.phase !== "poule" && m.phase !== "armageddon"
  );

  // Fin des poules : pause de 5 min avant le premier tour de la phase finale.
  if (allGroupDone && !hasKnockout) {
    return {
      signature: "poule:vers-finale",
      kind: "groups_to_knockout",
      durationMs: TEMPO_GROUPS_TO_KNOCKOUT_MS,
    };
  }

  // Entre deux journées de poules : pause de 2 min 30.
  if (currentGroupRound > 0 && currentGroupRound < maxRound) {
    const currentMatches = groupMatches.filter(
      (m) => m.round === currentGroupRound
    );
    if (currentMatches.length > 0 && currentMatches.every((m) => isMatchDone(m.status))) {
      return {
        signature: `poule:r${currentGroupRound}->r${currentGroupRound + 1}`,
        kind: "group_between_rounds",
        durationMs: TEMPO_GROUP_BETWEEN_ROUNDS_MS,
      };
    }
  }

  return null;
}

function computeKnockoutTempoPlan(input: TempoInput): TempoPlan | null {
  const knockoutMatches = input.matches.filter(
    (m) => m.phase !== "poule" && m.phase !== "armageddon"
  );
  if (knockoutMatches.length === 0) return null;

  const presentPhases = KNOCKOUT_ROUND_ORDER.filter((phase) =>
    knockoutMatches.some((m) => m.phase === phase)
  );

  for (let idx = 0; idx < presentPhases.length; idx += 1) {
    const phase = presentPhases[idx]!;
    const roundMatches = knockoutMatches.filter((m) => m.phase === phase);
    if (roundMatches.length === 0) continue;

    const roundDone = roundMatches.every((m) => isMatchDone(m.status));

    if (roundDone) {
      const nextPhase = presentPhases[idx + 1];
      if (!nextPhase) continue;

      const nextMatches = knockoutMatches.filter((m) => m.phase === nextPhase);
      if (nextMatches.length === 0) continue;

      const playersReady = nextMatches.every(
        (m) => m.playerAId !== null && m.playerBId !== null
      );
      const notStarted = nextMatches.every((m) => m.games.length === 0);
      if (playersReady && notStarted) {
        return {
          signature: `ko:${nextPhase}:debut`,
          kind: "knockout_between_rounds",
          durationMs: TEMPO_KNOCKOUT_BETWEEN_ROUNDS_MS,
        };
      }

      // Tour suivant déjà lancé ou terminé : on l'analyse à l'itération suivante.
      continue;
    }

    const evaluations = roundMatches
      .filter((m) => m.playerAId !== null && m.playerBId !== null)
      .map((m) => evaluateSeries(m.games, m.playerAId!, m.playerBId!));

    if (evaluations.length === 0) return null;

    const pending = evaluations.filter((e) => !e.isComplete);
    if (pending.length === 0) return null;

    // Toutes les confrontations non terminées attendent la même partie
    // suivante (2 ou 3) : la précédente vague est donc entièrement terminée.
    // L'Armageddon n'est jamais mis en pause.
    const actions = new Set(pending.map((e) => e.nextAction));
    if (actions.size === 1) {
      const action = Array.from(actions)[0];
      if (action === "create_game_2" || action === "create_game_3") {
        const targetGame = action === "create_game_2" ? 2 : 3;
        return {
          signature: `ko:${phase}:g${targetGame}`,
          kind: "knockout_between_games",
          durationMs: TEMPO_KNOCKOUT_BETWEEN_GAMES_MS,
        };
      }
    }

    return null;
  }

  return null;
}

/**
 * Détermine la pause de repos applicable à l'état courant du tournoi,
 * ou null si aucune pause n'est en cours.
 */
export function computeTempoPlan(input: TempoInput): TempoPlan | null {
  if (
    input.tournamentStatus !== "poules" &&
    input.tournamentStatus !== "phase_finale"
  ) {
    return null;
  }

  if (input.tournamentStatus === "poules") {
    return computeGroupTempoPlan(input);
  }
  return computeKnockoutTempoPlan(input);
}

const TEMPO_PREFIX = "tempo:";

export function getTempoPrefix(tournamentId: string): string {
  return `${TEMPO_PREFIX}${tournamentId}:`;
}

export function getTempoKey(tournamentId: string, signature: string): string {
  return `${getTempoPrefix(tournamentId)}${signature}`;
}

export function parseTempoKey(
  key: string
): { tournamentId: string; signature: string } | null {
  if (!key.startsWith(TEMPO_PREFIX)) return null;
  const rest = key.slice(TEMPO_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep <= 0) return null;
  const tournamentId = rest.slice(0, sep);
  const signature = rest.slice(sep + 1);
  if (!signature) return null;
  return { tournamentId, signature };
}

export interface TempoDescription {
  kind: TempoKind;
  message: string;
}

/**
 * Produit le libellé affiché à partir d'une signature de pause.
 */
export function describeTempoSignature(
  signature: string
): TempoDescription | null {
  const groupRoundMatch = /^poule:r(\d+)->r(\d+)$/.exec(signature);
  if (groupRoundMatch) {
    return {
      kind: "group_between_rounds",
      message: `Les matchs n°${groupRoundMatch[2]} reprennent dans`,
    };
  }

  if (signature === "poule:vers-finale") {
    return {
      kind: "groups_to_knockout",
      message: "La phase finale reprend dans",
    };
  }

  const knockoutGameMatch = /^ko:([a-z]+):g(\d+)$/.exec(signature);
  if (knockoutGameMatch) {
    const phase = knockoutGameMatch[1]!;
    const gameNumber = knockoutGameMatch[2]!;
    const phaseLabel = PHASE_LABELS[phase] ?? phase;
    return {
      kind: "knockout_between_games",
      message: `${phaseLabel} — la partie ${gameNumber} reprend dans`,
    };
  }

  const knockoutRoundMatch = /^ko:([a-z]+):debut$/.exec(signature);
  if (knockoutRoundMatch) {
    const phase = knockoutRoundMatch[1]!;
    const phaseLabel = PHASE_LABELS[phase] ?? phase;
    return {
      kind: "knockout_between_rounds",
      message: `${phaseLabel} — reprise dans`,
    };
  }

  return null;
}
