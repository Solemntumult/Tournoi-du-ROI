import { z } from "zod";

const POWER_OF_TWO_TARGETS = [2, 4, 8, 16] as const;

export interface BracketPlan {
  directQualifiers: number; // G * Q
  bestExtraNeeded: number; // nombre de meilleurs (Q+1)-ièmes (ex: meilleurs 3e si Q=2)
  targetBracketSize: number; // 2, 4, 8 ou 16
  valid: boolean;
  reason: string | null;
}

/**
 * Calcule la répartition des N joueurs dans G poules de tailles différant d'au plus 1.
 */
export function computeGroupSizes(playerCount: number, groupCount: number): number[] {
  const base = Math.floor(playerCount / groupCount);
  const remainder = playerCount % groupCount;
  return Array.from({ length: groupCount }, (_, index) =>
    index < remainder ? base + 1 : base
  );
}

/**
 * Vérifie si un entier correspond à une taille d'arbre finale autorisée (2, 4, 8, 16).
 */
export function isAllowedBracketSize(size: number): boolean {
  return (POWER_OF_TWO_TARGETS as readonly number[]).includes(size);
}

export interface GroupStageTimingEstimate {
  groupSizes: number[];
  maxGroupSize: number;
  totalRounds: number;
  matchesPerRound: number;
  hasByePerRound: boolean;
  baseMinutesPerRound: number;
  baseTotalMinutes: number;
  hasIncrement: boolean;
  maxDurationLabel: string;
}

/**
 * Formate une durée en minutes sous forme lisible (ex: "1h40", "2h20", "40 min").
 */
export function formatDurationMinutes(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  if (rounded < 60) {
    return `${rounded} min`;
  }
  const hours = Math.floor(rounded / 60);
  const minutes = rounded % 60;
  return `${hours}h${String(minutes).padStart(2, "0")}`;
}

/**
 * Estime la durée maximale de la phase de poules lorsque tous les matchs
 * de même numéro (toutes poules confondues) sont lancés simultanément.
 */
export function estimateGroupStageTiming(
  playerCount: number,
  groupCount: number,
  clockMinutes: number,
  clockIncrementSeconds: number
): GroupStageTimingEstimate | null {
  if (
    !Number.isFinite(playerCount) ||
    !Number.isFinite(groupCount) ||
    !Number.isFinite(clockMinutes) ||
    !Number.isFinite(clockIncrementSeconds) ||
    groupCount <= 0 ||
    playerCount < groupCount ||
    clockMinutes <= 0 ||
    clockIncrementSeconds < 0
  ) {
    return null;
  }

  const groupSizes = computeGroupSizes(playerCount, groupCount);
  const maxGroupSize = Math.max(...groupSizes);
  if (maxGroupSize < 2) return null;

  const totalRounds = maxGroupSize % 2 === 0 ? maxGroupSize - 1 : maxGroupSize;
  const matchesPerRound = groupSizes.reduce(
    (sum, size) => sum + Math.floor(size / 2),
    0
  );
  const hasByePerRound = groupSizes.some((size) => size % 2 === 1);
  const baseMinutesPerRound = clockMinutes * 2;
  const baseTotalMinutes = totalRounds * baseMinutesPerRound;
  const hasIncrement = clockIncrementSeconds > 0;
  const baseLabel = formatDurationMinutes(baseTotalMinutes);

  return {
    groupSizes,
    maxGroupSize,
    totalRounds,
    matchesPerRound,
    hasByePerRound,
    baseMinutesPerRound,
    baseTotalMinutes,
    hasIncrement,
    maxDurationLabel: hasIncrement ? `${baseLabel} + incrément` : baseLabel,
  };
}

/**
 * Retourne le libellé des repêchés (Q+1)-ièmes : ex. "3e"/"troisièmes" si Q=2,
 * "4e" si Q=3.
 */
export function getExtraQualifierLabel(
  qualifiersPerGroup: number,
  style: "short" | "plural" = "short"
): string {
  const rank = qualifiersPerGroup + 1;
  if (style === "plural") {
    return rank === 3 ? "troisièmes" : `${rank}e`;
  }
  return `${rank}e`;
}

/**
 * Calcule le plan de qualification vers la phase finale :
 * - qualifiés directs : G × Q
 * - si G × Q n'est pas une puissance de 2, complète jusqu'à la puissance de 2
 *   suivante (2, 4, 8 ou 16) avec les meilleurs (Q+1)-ièmes (ex. meilleurs 3e
 *   quand Q = 2), à condition qu'il y ait assez de poules et assez de joueurs
 *   par poule.
 */
export function computeBracketPlan(
  playerCount: number,
  groupCount: number,
  qualifiersPerGroup: number
): BracketPlan {
  const directQualifiers = groupCount * qualifiersPerGroup;

  if (groupCount <= 0 || qualifiersPerGroup <= 0 || playerCount < groupCount) {
    return {
      directQualifiers,
      bestExtraNeeded: 0,
      targetBracketSize: 0,
      valid: false,
      reason: "Paramètres de poules invalides.",
    };
  }

  const minGroupSize = Math.floor(playerCount / groupCount);
  if (qualifiersPerGroup > minGroupSize) {
    return {
      directQualifiers,
      bestExtraNeeded: 0,
      targetBracketSize: 0,
      valid: false,
      reason: `Le nombre de qualifiés par poule (${qualifiersPerGroup}) ne peut pas dépasser la taille de la plus petite poule (${minGroupSize}).`,
    };
  }

  const target = POWER_OF_TWO_TARGETS.find((size) => size >= directQualifiers);
  if (!target) {
    return {
      directQualifiers,
      bestExtraNeeded: 0,
      targetBracketSize: 0,
      valid: false,
      reason: `Le nombre de qualifiés directs (G × Q = ${directQualifiers}) dépasse le maximum autorisé de 16.`,
    };
  }

  const bestExtraNeeded = target - directQualifiers;
  if (bestExtraNeeded === 0) {
    return {
      directQualifiers,
      bestExtraNeeded: 0,
      targetBracketSize: target,
      valid: true,
      reason: null,
    };
  }

  const rankLabel = getExtraQualifierLabel(qualifiersPerGroup, "plural");

  if (minGroupSize < qualifiersPerGroup + 1) {
    return {
      directQualifiers,
      bestExtraNeeded,
      targetBracketSize: target,
      valid: false,
      reason: `Pour compléter jusqu'à ${target} qualifiés avec ${bestExtraNeeded} meilleurs ${rankLabel}, chaque poule doit compter au moins ${qualifiersPerGroup + 1} joueurs.`,
    };
  }

  if (bestExtraNeeded > groupCount) {
    return {
      directQualifiers,
      bestExtraNeeded,
      targetBracketSize: target,
      valid: false,
      reason: `G × Q = ${directQualifiers} nécessite ${bestExtraNeeded} meilleurs ${rankLabel} pour atteindre ${target}, mais il n'y a que ${groupCount} poules.`,
    };
  }

  return {
    directQualifiers,
    bestExtraNeeded,
    targetBracketSize: target,
    valid: true,
    reason: null,
  };
}

/**
 * Schéma Zod de création d'un tournoi (section 3.1 de AGENTS.md + meilleurs 3e).
 */
export const createTournamentSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Le nom du tournoi doit contenir au moins 3 caractères.")
      .max(80, "Le nom du tournoi ne peut pas dépasser 80 caractères."),
    playerCount: z.coerce
      .number()
      .int("Le nombre de joueurs doit être un entier.")
      .min(2, "Il faut au moins 2 joueurs.")
      .max(128, "Maximum 128 joueurs par tournoi."),
    groupCount: z.coerce
      .number()
      .int("Le nombre de poules doit être un entier.")
      .min(1, "Il faut au moins 1 poule.")
      .max(16, "Maximum 16 poules."),
    qualifiersPerGroup: z.coerce
      .number()
      .int("Le nombre de qualifiés par poule doit être un entier.")
      .min(1, "Il faut au moins 1 qualifié par poule.")
      .max(8, "Maximum 8 qualifiés par poule.")
      .default(2),
    clockMinutes: z.coerce
      .number()
      .int("La cadence en minutes doit être un entier.")
      .min(1, "La cadence minimale est de 1 minute.")
      .max(180, "La cadence maximale est de 180 minutes."),
    clockIncrementSeconds: z.coerce
      .number()
      .int("L'incrément doit être un entier.")
      .min(0, "L'incrément ne peut pas être négatif.")
      .max(60, "L'incrément maximal est de 60 secondes."),
    armageddonMinutes: z.coerce
      .number()
      .int("La cadence Armageddon en minutes doit être un entier.")
      .min(1, "La cadence Armageddon minimale est de 1 minute.")
      .max(30, "La cadence Armageddon maximale est de 30 minutes."),
    armageddonIncrementSeconds: z.coerce
      .number()
      .int("L'incrément Armageddon doit être un entier.")
      .min(0, "L'incrément Armageddon ne peut pas être négatif.")
      .max(30, "L'incrément Armageddon maximal est de 30 secondes."),
    roundWindowHours: z.coerce
      .number()
      .int("La fenêtre de jeu doit être un entier (en heures).")
      .min(1, "La fenêtre de jeu minimale est de 1 heure.")
      .max(168, "La fenêtre de jeu maximale est de 168 heures (7 jours).")
      .default(48),
    rated: z.boolean().default(false),
    startsAt: z
      .string()
      .trim()
      .nullable()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : null))
      .refine(
        (value) => value === null || !Number.isNaN(Date.parse(value)),
        "La date de début du tournoi est invalide."
      ),
  })
  .superRefine((data, ctx) => {
    if (data.playerCount % 2 !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["playerCount"],
        message: "Le nombre de joueurs doit obligatoirement être pair.",
      });
    }

    if (data.groupCount > data.playerCount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["groupCount"],
        message: "Le nombre de poules ne peut pas dépasser le nombre de joueurs.",
      });
      return;
    }

    const minGroupSize = Math.floor(data.playerCount / data.groupCount);
    if (minGroupSize < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["groupCount"],
        message: "Chaque poule doit contenir au moins 2 joueurs.",
      });
      return;
    }

    const plan = computeBracketPlan(
      data.playerCount,
      data.groupCount,
      data.qualifiersPerGroup
    );
    if (!plan.valid && plan.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["qualifiersPerGroup"],
        message: plan.reason,
      });
    }
  });

export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;

/**
 * Retourne un avertissement si les poules n'ont pas toutes la même taille.
 */
export function getGroupBalanceWarning(
  playerCount: number,
  groupCount: number
): string | null {
  if (groupCount <= 0 || playerCount < groupCount) return null;
  if (playerCount % groupCount === 0) return null;
  const sizes = computeGroupSizes(playerCount, groupCount);
  return `Attention : ${playerCount} joueurs ne se divisent pas exactement en ${groupCount} poules. Répartition appliquée : ${sizes.join(", ")} joueurs par poule.`;
}

/**
 * Formate une description courte du plan de phase finale.
 */
export function formatBracketSummary(
  playerCount: number,
  groupCount: number,
  qualifiersPerGroup: number
): string {
  const plan = computeBracketPlan(playerCount, groupCount, qualifiersPerGroup);
  if (!plan.valid) {
    return plan.reason ?? "Configuration invalide.";
  }
  if (plan.bestExtraNeeded === 0) {
    return `${plan.targetBracketSize} qualifiés directs (${groupCount} × ${qualifiersPerGroup}).`;
  }
  const rankLabel = `meilleurs ${getExtraQualifierLabel(qualifiersPerGroup, "short")}`;
  return `${plan.targetBracketSize} qualifiés : ${plan.directQualifiers} directs (${groupCount} × ${qualifiersPerGroup}) + ${plan.bestExtraNeeded} ${rankLabel}.`;
}

/**
 * Schéma Zod d'inscription d'un joueur.
 */
export const registerPlayerSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Le nom affiché doit contenir au moins 2 caractères.")
    .max(50, "Le nom affiché ne peut pas dépasser 50 caractères."),
  lichessUsername: z
    .string()
    .trim()
    .min(2, "L'identifiant Lichess est requis.")
    .max(30, "L'identifiant Lichess est trop long.")
    .regex(
      /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/,
      "Identifiant Lichess invalide (lettres, chiffres, tirets et underscores uniquement)."
    ),
});

export type RegisterPlayerInput = z.infer<typeof registerPlayerSchema>;

/**
 * Formate une cadence en secondes sous forme "10+5".
 */
export function formatClock(
  limitSeconds: number,
  incrementSeconds: number
): string {
  const minutes = Math.floor(limitSeconds / 60);
  return `${minutes}+${incrementSeconds}`;
}

/**
 * Indique si une date de début planifiée se situe dans le futur.
 */
export function isScheduledInFuture(date: Date | null | undefined): boolean {
  if (!date) return false;
  return date.getTime() > Date.now();
}

export const TOURNAMENT_STATUS_LABELS: Record<string, string> = {
  inscriptions: "Inscriptions ouvertes",
  poules: "Phase de poules",
  phase_finale: "Phase finale",
  termine: "Terminé",
};
