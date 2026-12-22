import { sql } from "drizzle-orm";
import {
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Statut global d'un tournoi.
 */
export const tournamentStatusEnum = pgEnum("tournament_status", [
  "inscriptions",
  "poules",
  "phase_finale",
  "termine",
]);

/**
 * Phase d'un match (poule ou tour d'élimination directe).
 */
export const matchPhaseEnum = pgEnum("match_phase", [
  "poule",
  "seizieme",
  "huitieme",
  "quart",
  "demi",
  "finale",
  "armageddon",
]);

/**
 * Statut d'un match (confrontation entre deux joueurs).
 */
export const matchStatusEnum = pgEnum("match_status", [
  "a_jouer",
  "en_cours",
  "termine",
  "annule",
]);

/**
 * Statut d'une partie Lichess individuelle.
 */
export const gameStatusEnum = pgEnum("game_status", [
  "a_creer",
  "creee",
  "en_cours",
  "terminee",
  "annulee",
  "expiree",
]);

/**
 * Résultat d'une partie Lichess terminée.
 */
export const gameResultEnum = pgEnum("game_result", ["white", "black", "draw"]);

/**
 * Table des tournois.
 */
export const tournaments = pgTable("tournament", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  status: tournamentStatusEnum("status").notNull().default("inscriptions"),
  playerCount: integer("player_count").notNull(), // N (pair)
  groupCount: integer("group_count").notNull(), // G
  qualifiersPerGroup: integer("qualifiers_per_group").notNull().default(2), // Q
  // Cadence poules & phase finale (secondes)
  clockLimitSeconds: integer("clock_limit_seconds").notNull(),
  clockIncrementSeconds: integer("clock_increment_seconds").notNull(),
  // Cadence Armageddon (secondes)
  armageddonLimitSeconds: integer("armageddon_limit_seconds").notNull(),
  armageddonIncrementSeconds: integer("armageddon_increment_seconds").notNull(),
  rated: boolean("rated").notNull().default(false),
  currentGroupRound: integer("current_group_round").notNull().default(0),
  roundWindowHours: integer("round_window_hours").notNull().default(48),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Poules d'un tournoi (A, B, C...).
 */
export const groups = pgTable(
  "group",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // ex: "A", "B", "C"
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("group_tournament_name_idx").on(table.tournamentId, table.name),
  ]
);

/**
 * Joueurs inscrits à un tournoi.
 */
export const players = pgTable(
  "player",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    lichessUsername: text("lichess_username").notNull(), // stocké en minuscules normalisées
    lichessUsernameDisplay: text("lichess_username_display").notNull(), // casse originale Lichess
    groupId: uuid("group_id").references(() => groups.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("player_tournament_username_idx").on(
      table.tournamentId,
      table.lichessUsername
    ),
  ]
);

/**
 * Match (confrontation en poule ou série de phase finale).
 */
export const matches = pgTable("match", {
  id: uuid("id").defaultRandom().primaryKey(),
  tournamentId: uuid("tournament_id")
    .notNull()
    .references(() => tournaments.id, { onDelete: "cascade" }),
  phase: matchPhaseEnum("phase").notNull(),
  groupId: uuid("group_id").references(() => groups.id, {
    onDelete: "set null",
  }),
  round: integer("round").notNull(), // n° de journée en poule, ou position dans le tour en phase finale
  bracketSlot: integer("bracket_slot"), // position stable dans l'arbre final
  playerAId: uuid("player_a_id").references(() => players.id, {
    onDelete: "set null",
  }),
  playerBId: uuid("player_b_id").references(() => players.id, {
    onDelete: "set null",
  }),
  status: matchStatusEnum("status").notNull().default("a_jouer"),
  winnerId: uuid("winner_id").references(() => players.id, {
    onDelete: "set null",
  }),
  nextMatchId: uuid("next_match_id"),
  nextMatchSlot: text("next_match_slot"), // "a" | "b"
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
},
(table) => [
  // Empêche qu'un même emplacement de l'arbre final soit créé deux fois
  // (index partiel : les matchs de poule partagent round/bracket_slot entre poules).
  uniqueIndex("match_knockout_slot_unique_idx")
    .on(table.tournamentId, table.phase, table.round, table.bracketSlot)
    .where(sql`"phase" <> 'poule'`),
]);

/**
 * Partie Lichess rattachée à un match.
 */
export const games = pgTable(
  "game",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    gameNumber: integer("game_number").notNull(), // 1 en poule ; 1, 2, 3 (ou 4 pour Armageddon) en phase finale
    isArmageddon: boolean("is_armageddon").notNull().default(false),
    whitePlayerId: uuid("white_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    blackPlayerId: uuid("black_player_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    lichessGameId: text("lichess_game_id").unique(),
    lichessUrl: text("lichess_url"),
    lichessStatus: text("lichess_status"), // statut brut retourné par Lichess
    status: gameStatusEnum("status").notNull().default("a_creer"),
    result: gameResultEnum("result"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("game_match_number_idx").on(table.matchId, table.gameNumber),
  ]
);

/**
 * Verrou et horodatage de synchronisation Lichess (évite tout état en mémoire sur Vercel).
 */
export const syncStates = pgTable("sync_state", {
  key: text("key").primaryKey(), // ex: "global" ou "tournament:<uuid>"
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  rateLimitedUntil: timestamp("rate_limited_until", { withTimezone: true }),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Journal d'audit des corrections manuelles effectuées par l'organisateur.
 */
export const auditLogs = pgTable("audit_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  tournamentId: uuid("tournament_id").references(() => tournaments.id, {
    onDelete: "set null",
  }),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(), // ex: "game", "match", "tournament"
  entityId: text("entity_id").notNull(),
  reason: text("reason"),
  details: jsonb("details"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
