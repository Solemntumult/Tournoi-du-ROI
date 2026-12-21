/**
 * Logique pure de déclenchement des signaux sonores sur le compte à rebours
 * des temps de repos (pauses de 2 min 30, 5 min, 1 min).
 */

export const TEMPO_WARNING_SECONDS = 15;
export const TEMPO_COUNTDOWN_SECONDS = 3;

export type TempoSoundCue = "warning_15s" | "countdown_3s" | "resume_0s";

export interface TempoSoundEvalInput {
  initialSeconds: number;
  remainingSeconds: number;
  played15s: boolean;
  played3s: boolean;
  played0s: boolean;
}

/**
 * Détermine quel signal sonore déclencher à l'instant courant, ou null si aucun.
 * Tolère les éventuels sauts de seconde liés à la mise en veille d'onglet.
 */
export function evaluateTempoSoundCue(
  input: TempoSoundEvalInput
): TempoSoundCue | null {
  const {
    initialSeconds,
    remainingSeconds,
    played15s,
    played3s,
    played0s,
  } = input;

  if (initialSeconds <= 0) return null;

  if (remainingSeconds <= 0 && !played0s) {
    return "resume_0s";
  }

  if (
    initialSeconds >= TEMPO_COUNTDOWN_SECONDS &&
    remainingSeconds <= TEMPO_COUNTDOWN_SECONDS &&
    remainingSeconds > 0 &&
    !played3s
  ) {
    return "countdown_3s";
  }

  if (
    initialSeconds >= TEMPO_WARNING_SECONDS &&
    remainingSeconds <= TEMPO_WARNING_SECONDS &&
    remainingSeconds > TEMPO_COUNTDOWN_SECONDS &&
    !played15s
  ) {
    return "warning_15s";
  }

  return null;
}
