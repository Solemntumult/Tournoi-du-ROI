import { z } from "zod";

const POWER_OF_TWO_ALLOWED = new Set([2, 4, 8, 16]);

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
 * Vérifie si un entier correspond au nombre de qualifiés autorisé en phase finale.
 */
export function isAllowedBracketSize(size: number): boolean {
  return POWER_OF_TWO_ALLOWED.has(size);
}

/**
 * Schéma Zod de création d'un tournoi (section 3.1 de AGENTS.md).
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
    }

    if (data.qualifiersPerGroup > minGroupSize) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["qualifiersPerGroup"],
        message: `Le nombre de qualifiés par poule ne peut pas dépasser la taille de la plus petite poule (${minGroupSize}).`,
      });
    }

    const totalQualifiers = data.groupCount * data.qualifiersPerGroup;
    if (!isAllowedBracketSize(totalQualifiers)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["qualifiersPerGroup"],
        message: `Le nombre total de qualifiés (G × Q = ${totalQualifiers}) doit être une puissance de 2 (2, 4, 8 ou 16).`,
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

export const TOURNAMENT_STATUS_LABELS: Record<string, string> = {
  inscriptions: "Inscriptions ouvertes",
  poules: "Phase de poules",
  phase_finale: "Phase finale",
  termine: "Terminé",
};
