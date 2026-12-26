import { z } from "zod";
import {
  generateRoundRobinSchedule,
  type RoundRobinPairing,
} from "./round-robin";
import {
  computeGroupStandings,
  type FinishedGroupGame,
  type StandingRow,
} from "./standings";

export const LEAGUE_MIN_PLAYERS = 4;
export const LEAGUE_MAX_PLAYERS = 14;
export const LEAGUE_DEFAULT_GRACE_MINUTES = 15;
export const LEAGUE_DEFAULT_WINDOW_HOURS = 24;
export const LEAGUE_OPEN_HOUR_LOCAL = 8; // Ouverture automatique des défis le matin du jour J à 08h00
export const LEAGUE_DOUBLE_HEADER_GAP_MINUTES = 45;

export const WEEKDAY_OPTIONS = [
  { value: 1, short: "Lun", label: "Lundi" },
  { value: 2, short: "Mar", label: "Mardi" },
  { value: 3, short: "Mer", label: "Mercredi" },
  { value: 4, short: "Jeu", label: "Jeudi" },
  { value: 5, short: "Ven", label: "Vendredi" },
  { value: 6, short: "Sam", label: "Samedi" },
  { value: 0, short: "Dim", label: "Dimanche" },
] as const;

export interface DoubleRoundRobinRound<T extends { id: string }> {
  round: number; // 1 .. 2*R
  leg: "aller" | "retour";
  pairings: RoundRobinPairing<T>[];
  bye: T | null;
}

export interface DoubleRoundRobinSchedule<T extends { id: string }> {
  totalRounds: number;
  firstLegRounds: number;
  rounds: DoubleRoundRobinRound<T>[];
}

/**
 * Calcule le nombre de journées nécessaires pour un championnat aller-retour.
 */
export function getDoubleRoundRobinTotalRounds(playerCount: number): number {
  if (playerCount < 2) return 0;
  const singleRounds = playerCount % 2 === 0 ? playerCount - 1 : playerCount;
  return singleRounds * 2;
}

/**
 * Calcule le nombre maximum de joueurs pouvant tenir dans `maxCapacityRounds`
 * journées aller-retour sur la période choisie.
 */
export function getMaxPlayersForRounds(maxCapacityRounds: number): number {
  if (maxCapacityRounds < 2) return 0;
  const upperBound = Math.floor(maxCapacityRounds / 2) + 1;
  for (let count = upperBound; count >= 2; count -= 1) {
    if (getDoubleRoundRobinTotalRounds(count) <= maxCapacityRounds) {
      return count;
    }
  }
  return 0;
}

/**
 * Génère un calendrier aller-retour complet (type Ligue 1 / Premier League) :
 * - Phase Aller : chaque joueur affronte tous les autres une fois
 * - Phase Retour : mêmes affiches avec couleurs Blancs / Noirs inversées.
 */
export function generateDoubleRoundRobinSchedule<T extends { id: string }>(
  players: readonly T[]
): DoubleRoundRobinSchedule<T> {
  const firstLeg = generateRoundRobinSchedule(players);
  if (firstLeg.totalRounds === 0) {
    return { totalRounds: 0, firstLegRounds: 0, rounds: [] };
  }

  const allerRounds: DoubleRoundRobinRound<T>[] = firstLeg.rounds.map((r) => ({
    round: r.round,
    leg: "aller",
    pairings: r.pairings,
    bye: r.bye,
  }));

  const retourRounds: DoubleRoundRobinRound<T>[] = firstLeg.rounds.map((r) => {
    const roundNum = firstLeg.totalRounds + r.round;
    return {
      round: roundNum,
      leg: "retour",
      pairings: r.pairings.map((p) => ({
        round: roundNum,
        white: p.black,
        black: p.white,
      })),
      bye: r.bye,
    };
  });

  return {
    totalRounds: firstLeg.totalRounds * 2,
    firstLegRounds: firstLeg.totalRounds,
    rounds: [...allerRounds, ...retourRounds],
  };
}

export interface PlannedLeagueRoundSlot {
  roundNumber: number;
  opensAt: Date;
  scheduledAt: Date;
  graceEndsAt: Date;
  closesAt: Date;
  isDoubleHeaderSecond: boolean;
}

export interface LeagueSchedulePlanResult {
  valid: boolean;
  reason: string | null;
  totalRounds: number;
  availableDaysCount: number;
  maxCapacityRounds: number;
  doubleHeaderDaysCount: number;
  slots: PlannedLeagueRoundSlot[];
}

/**
 * Construit un Date UTC correspondant à une date locale (année, mois, jour, heure, minute)
 * selon `timezoneOffsetMinutes` (identique à `Date.prototype.getTimezoneOffset()`).
 */
function makeDateWithOffset(
  year: number,
  monthZeroBased: number,
  day: number,
  hour: number,
  minute: number,
  timezoneOffsetMinutes: number
): Date {
  const utcMs =
    Date.UTC(year, monthZeroBased, day, hour, minute, 0, 0) +
    timezoneOffsetMinutes * 60_000;
  return new Date(utcMs);
}

/**
 * Extrait les composantes calendaires dans le fuseau défini par `timezoneOffsetMinutes`.
 */
function getLocalParts(date: Date, timezoneOffsetMinutes: number) {
  const shifted = new Date(date.getTime() - timezoneOffsetMinutes * 60_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
  };
}

/**
 * Planifie les dates et créneaux de toutes les journées d'une Ligue des Challengers
 * entre `startsAt` et `endsAt` sur les jours de la semaine choisis (`matchDays`).
 */
export function planLeagueScheduleDates(params: {
  playerCount: number;
  startsAt: Date;
  endsAt: Date;
  matchDays: readonly number[];
  matchTimeHour: number;
  matchTimeMinute: number;
  timezoneOffsetMinutes: number;
  allowDoubleHeader: boolean;
  gracePeriodMinutes: number;
  roundWindowHours: number;
}): LeagueSchedulePlanResult {
  const {
    playerCount,
    startsAt,
    endsAt,
    matchDays,
    matchTimeHour,
    matchTimeMinute,
    timezoneOffsetMinutes,
    allowDoubleHeader,
    gracePeriodMinutes,
    roundWindowHours,
  } = params;

  const totalRounds = getDoubleRoundRobinTotalRounds(playerCount);
  if (totalRounds === 0) {
    return {
      valid: false,
      reason: "Il faut au moins 2 joueurs pour générer un calendrier.",
      totalRounds: 0,
      availableDaysCount: 0,
      maxCapacityRounds: 0,
      doubleHeaderDaysCount: 0,
      slots: [],
    };
  }

  const allowedDaySet = new Set(
    matchDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  );
  if (allowedDaySet.size === 0) {
    return {
      valid: false,
      reason: "Sélectionnez au moins un jour de match dans la semaine.",
      totalRounds,
      availableDaysCount: 0,
      maxCapacityRounds: 0,
      doubleHeaderDaysCount: 0,
      slots: [],
    };
  }

  if (endsAt.getTime() <= startsAt.getTime()) {
    return {
      valid: false,
      reason: "La date de fin de la ligue doit être postérieure à la date de début.",
      totalRounds,
      availableDaysCount: 0,
      maxCapacityRounds: 0,
      doubleHeaderDaysCount: 0,
      slots: [],
    };
  }

  const startParts = getLocalParts(startsAt, timezoneOffsetMinutes);
  const endParts = getLocalParts(endsAt, timezoneOffsetMinutes);
  const candidateDays: Array<{ year: number; month: number; day: number }> = [];

  // Itère jour par jour en temps calendaire local (plafonné à 90 jours par sécurité).
  for (let offset = 0; offset < 90; offset += 1) {
    const cursorUtc = new Date(
      Date.UTC(startParts.year, startParts.month, startParts.day + offset, 12, 0, 0)
    );
    const y = cursorUtc.getUTCFullYear();
    const m = cursorUtc.getUTCMonth();
    const d = cursorUtc.getUTCDate();
    const endCursorUtc = Date.UTC(endParts.year, endParts.month, endParts.day, 12, 0, 0);
    if (cursorUtc.getTime() > endCursorUtc) break;

    if (!allowedDaySet.has(cursorUtc.getUTCDay())) continue;

    const scheduledCandidate = makeDateWithOffset(
      y,
      m,
      d,
      matchTimeHour,
      matchTimeMinute,
      timezoneOffsetMinutes
    );

    if (
      scheduledCandidate.getTime() >= startsAt.getTime() &&
      scheduledCandidate.getTime() <= endsAt.getTime()
    ) {
      candidateDays.push({ year: y, month: m, day: d });
    }
  }

  const availableDaysCount = candidateDays.length;
  const maxCapacityRounds = availableDaysCount * (allowDoubleHeader ? 2 : 1);

  if (maxCapacityRounds < totalRounds) {
    return {
      valid: false,
      reason: `Pour ${playerCount} joueurs (${totalRounds} journées aller-retour), il n'y a que ${availableDaysCount} jour(s) de match disponible(s) entre ces dates (capacité ${maxCapacityRounds}). Ajoutez des jours de match, prolongez la période, autorisez 2 matchs/soirée ou réduisez le nombre de joueurs.`,
      totalRounds,
      availableDaysCount,
      maxCapacityRounds,
      doubleHeaderDaysCount: 0,
      slots: [],
    };
  }

  // Si on a au moins autant de jours que de journées, on choisit `totalRounds`
  // dates réparties régulièrement (en gardant toujours le premier et dernier jour si possible).
  const perDayCounts = new Array<number>(availableDaysCount).fill(0);

  if (availableDaysCount >= totalRounds) {
    if (totalRounds === 1) {
      perDayCounts[0] = 1;
    } else {
      for (let i = 0; i < totalRounds; i += 1) {
        const index = Math.round(
          (i * (availableDaysCount - 1)) / (totalRounds - 1)
        );
        perDayCounts[index] = 1;
      }
      // Sécurité anti-collision d'arrondi : assure exactement totalRounds jours.
      let assigned = perDayCounts.reduce((acc, c) => acc + c, 0);
      for (let i = 0; i < availableDaysCount && assigned < totalRounds; i += 1) {
        if (perDayCounts[i] === 0) {
          perDayCounts[i] = 1;
          assigned += 1;
        }
      }
    }
  } else {
    // Chaque jour reçoit 1 journée, puis on répartit les doubles journées de façon équilibrée.
    perDayCounts.fill(1);
    const extra = totalRounds - availableDaysCount;
    for (let i = 0; i < extra; i += 1) {
      const index =
        extra === 1
          ? Math.floor(availableDaysCount / 2)
          : Math.round((i * (availableDaysCount - 1)) / (extra - 1));
      if (perDayCounts[index]! < 2) {
        perDayCounts[index] = 2;
      } else {
        const fallback = perDayCounts.findIndex((c) => c < 2);
        if (fallback !== -1) perDayCounts[fallback] = 2;
      }
    }
  }

  const slots: PlannedLeagueRoundSlot[] = [];
  let roundNumber = 1;
  let doubleHeaderDaysCount = 0;

  for (let i = 0; i < availableDaysCount; i += 1) {
    const count = perDayCounts[i]!;
    if (count === 0) continue;
    if (count === 2) doubleHeaderDaysCount += 1;

    const dayInfo = candidateDays[i]!;
    const firstScheduled = makeDateWithOffset(
      dayInfo.year,
      dayInfo.month,
      dayInfo.day,
      matchTimeHour,
      matchTimeMinute,
      timezoneOffsetMinutes
    );

    const openHour = Math.min(LEAGUE_OPEN_HOUR_LOCAL, matchTimeHour);
    const morningOpen = makeDateWithOffset(
      dayInfo.year,
      dayInfo.month,
      dayInfo.day,
      openHour,
      0,
      timezoneOffsetMinutes
    );
    const firstOpensAt =
      morningOpen.getTime() < startsAt.getTime()
        ? new Date(startsAt.getTime())
        : morningOpen;

    slots.push({
      roundNumber,
      opensAt:
        firstOpensAt.getTime() <= firstScheduled.getTime()
          ? firstOpensAt
          : firstScheduled,
      scheduledAt: firstScheduled,
      graceEndsAt: new Date(
        firstScheduled.getTime() + gracePeriodMinutes * 60_000
      ),
      closesAt: new Date(
        firstScheduled.getTime() + roundWindowHours * 3_600_000
      ),
      isDoubleHeaderSecond: false,
    });
    roundNumber += 1;

    if (count === 2) {
      const secondScheduled = new Date(
        firstScheduled.getTime() + LEAGUE_DOUBLE_HEADER_GAP_MINUTES * 60_000
      );
      // La 2e journée du soir ouvre au coup d'envoi de la 1re journée pour ne pas la précéder.
      slots.push({
        roundNumber,
        opensAt: firstScheduled,
        scheduledAt: secondScheduled,
        graceEndsAt: new Date(
          secondScheduled.getTime() + gracePeriodMinutes * 60_000
        ),
        closesAt: new Date(
          secondScheduled.getTime() + roundWindowHours * 3_600_000
        ),
        isDoubleHeaderSecond: true,
      });
      roundNumber += 1;
    }
  }

  return {
    valid: true,
    reason: null,
    totalRounds,
    availableDaysCount,
    maxCapacityRounds,
    doubleHeaderDaysCount,
    slots,
  };
}

export interface LeagueStandingPlayer {
  id: string;
  displayName: string;
  lichessUsernameDisplay: string;
}

/**
 * Calcule le classement officiel de la Ligue des Challengers :
 * - Victoire : 3 pts, Nulle : 1 pt, Défaite : 0 pt
 * - Départages : Points -> Confrontation directe (aller + retour) -> Victoires.
 */
export function computeLeagueStandings(
  players: readonly LeagueStandingPlayer[],
  finishedGames: readonly FinishedGroupGame[]
): StandingRow[] {
  return computeGroupStandings(
    players.map((p) => ({
      ...p,
      groupId: "league",
    })),
    finishedGames,
    "Ligue"
  );
}

/**
 * Indique si une journée de Ligue des Challengers est réellement terminée.
 * Les matchs `expiree` bloquent la clôture tant qu'ils ne sont pas rejoués
 * (après reprise de pause) ou corrigés par l'organisateur.
 */
export function isLeagueRoundComplete(
  matchStatuses: readonly (
    | "a_creer"
    | "creee"
    | "en_cours"
    | "terminee"
    | "annulee"
    | "expiree"
  )[]
): boolean {
  return matchStatuses.every(
    (status) => status === "terminee" || status === "annulee"
  );
}

/**
 * Indique s'il existe une égalité non départagée pour la 1re place de la Ligue
 * (place de Challenger officiel).
 */
export function hasLeagueFirstPlaceTie(standings: readonly StandingRow[]): boolean {
  if (standings.length < 2) return false;
  const first = standings[0]!;
  const second = standings[1]!;
  return (
    first.points === second.points &&
    first.needsTiebreakDecision &&
    second.needsTiebreakDecision
  );
}

/**
 * Formate une cadence Lichess en secondes ("10+5").
 */
export function formatLeagueClock(
  limitSeconds: number,
  incrementSeconds: number
): string {
  const minutes = Math.floor(limitSeconds / 60);
  return `${minutes}+${incrementSeconds}`;
}

export const LEAGUE_STATUS_LABELS: Record<string, string> = {
  inscriptions: "Inscriptions ouvertes",
  en_cours: "En cours",
  terminee: "Terminée",
};

export const DUEL_STATUS_LABELS: Record<string, string> = {
  en_attente: "En attente du coup d'envoi",
  en_cours: "Duel en cours",
  termine: "Duel terminé",
};

/**
 * Schéma Zod de création d'une Ligue des Challengers.
 */
export const createLeagueSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Le nom de la ligue doit contenir au moins 3 caractères.")
      .max(80, "Le nom de la ligue ne peut pas dépasser 80 caractères."),
    maxPlayers: z.coerce
      .number()
      .int("Le nombre maximum de joueurs doit être un entier.")
      .min(0, "Le nombre maximum de joueurs ne peut pas être négatif.")
      .optional()
      .default(0),
    clockMinutes: z.coerce
      .number()
      .int("La cadence en minutes doit être un entier.")
      .min(1, "La cadence minimale est de 1 minute.")
      .max(60, "La cadence maximale en ligue est de 60 minutes."),
    clockIncrementSeconds: z.coerce
      .number()
      .int("L'incrément doit être un entier.")
      .min(0, "L'incrément ne peut pas être négatif.")
      .max(60, "L'incrément maximal est de 60 secondes."),
    rated: z.boolean().default(false),
    registrationClosesAt: z
      .string()
      .trim()
      .refine((v) => !Number.isNaN(Date.parse(v)), "Date de clôture des inscriptions invalide."),
    startsAt: z
      .string()
      .trim()
      .refine((v) => !Number.isNaN(Date.parse(v)), "Date de début de la ligue invalide."),
    endsAt: z
      .string()
      .trim()
      .refine((v) => !Number.isNaN(Date.parse(v)), "Date de fin de la ligue invalide."),
    matchDays: z
      .array(z.coerce.number().int().min(0).max(6))
      .min(1, "Choisissez au moins un jour de match dans la semaine.")
      .max(7),
    matchTimeHour: z.coerce.number().int().min(0).max(23).default(20),
    matchTimeMinute: z.coerce.number().int().min(0).max(59).default(0),
    timezoneOffsetMinutes: z.coerce.number().int().min(-840).max(840).default(-60),
    allowDoubleHeader: z.boolean().default(true),
    gracePeriodMinutes: z.coerce
      .number()
      .int()
      .min(5, "Le délai de grâce minimal est de 5 minutes.")
      .max(60, "Le délai de grâce maximal est de 60 minutes.")
      .default(LEAGUE_DEFAULT_GRACE_MINUTES),
    roundWindowHours: z.coerce
      .number()
      .int()
      .min(4, "La fenêtre de jeu minimale est de 4 heures.")
      .max(72, "La fenêtre de jeu maximale est de 72 heures.")
      .default(LEAGUE_DEFAULT_WINDOW_HOURS),
  })
  .superRefine((data, ctx) => {
    const regClose = Date.parse(data.registrationClosesAt);
    const start = Date.parse(data.startsAt);
    const end = Date.parse(data.endsAt);

    if (end <= start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAt"],
        message: "La date de fin doit être postérieure à la date de début.",
      });
      return;
    }

    if (regClose > start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["registrationClosesAt"],
        message: "La clôture des inscriptions doit avoir lieu avant (ou au moment) du début de la ligue.",
      });
    }

    const durationDays = (end - start) / (24 * 60 * 60 * 1000);
    if (durationDays > 45) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAt"],
        message: "Une Ligue des Challengers doit tenir dans une période de 45 jours maximum.",
      });
    }

    // Valide que la période offre au moins la capacité minimale (LEAGUE_MIN_PLAYERS).
    const preview = planLeagueScheduleDates({
      playerCount: LEAGUE_MIN_PLAYERS,
      startsAt: new Date(start),
      endsAt: new Date(end),
      matchDays: data.matchDays,
      matchTimeHour: data.matchTimeHour,
      matchTimeMinute: data.matchTimeMinute,
      timezoneOffsetMinutes: data.timezoneOffsetMinutes,
      allowDoubleHeader: data.allowDoubleHeader,
      gracePeriodMinutes: data.gracePeriodMinutes,
      roundWindowHours: data.roundWindowHours,
    });

    if (!preview.valid && preview.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAt"],
        message: preview.reason,
      });
    }
  });

export type CreateLeagueInput = z.infer<typeof createLeagueSchema>;

/**
 * Schéma Zod de création d'un Duel pour le Trône (6 parties + Armageddon).
 */
export const createDuelSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Le titre du duel doit contenir au moins 3 caractères.")
    .max(80, "Le titre du duel ne peut pas dépasser 80 caractères."),
  leagueId: z.string().uuid().nullable().optional(),
  kingDisplayName: z.string().trim().min(2).max(50).optional(),
  kingLichessUsername: z.string().trim().min(2).max(30).optional(),
  challengerDisplayName: z.string().trim().min(2).max(50).optional(),
  challengerLichessUsername: z.string().trim().min(2).max(30).optional(),
  clockMinutes: z.coerce.number().int().min(1).max(180).default(10),
  clockIncrementSeconds: z.coerce.number().int().min(0).max(60).default(5),
  armageddonMinutes: z.coerce.number().int().min(1).max(30).default(3),
  armageddonIncrementSeconds: z.coerce.number().int().min(0).max(30).default(2),
  roundWindowHours: z.coerce.number().int().min(1).max(168).default(48),
  rated: z.boolean().default(false),
  scheduledAt: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => v === null || !Number.isNaN(Date.parse(v)),
      "La date planifiée du duel est invalide."
    ),
  startImmediately: z.boolean().default(false),
});
