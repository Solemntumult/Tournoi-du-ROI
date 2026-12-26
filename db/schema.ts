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
 * Statut global d'une Ligue des Challengers.
 */
export const leagueStatusEnum = pgEnum("league_status", [
  "inscriptions",
  "en_cours",
  "terminee",
]);

/**
 * Statut d'un Duel pour le Trône (Roi vs Challenger).
 */
export const duelStatusEnum = pgEnum("duel_status", [
  "en_attente",
  "en_cours",
  "termine",
]);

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
  entityType: text("entity_type").notNull(), // ex: "game", "match", "tournament", "league", "duel"
  entityId: text("entity_id").notNull(),
  reason: text("reason"),
  details: jsonb("details"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Ligue des Challengers (format aller-retour mensuel type championnat de football).
 */
export const challengerLeagues = pgTable("challenger_league", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  status: leagueStatusEnum("status").notNull().default("inscriptions"),
  maxPlayers: integer("max_players").notNull().default(10),
  clockLimitSeconds: integer("clock_limit_seconds").notNull(),
  clockIncrementSeconds: integer("clock_increment_seconds").notNull(),
  rated: boolean("rated").notNull().default(false),
  registrationClosesAt: timestamp("registration_closes_at", {
    withTimezone: true,
  }).notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  matchDays: jsonb("match_days").$type<number[]>().notNull(), // 0 (dim.) à 6 (sam.)
  matchTimeHour: integer("match_time_hour").notNull().default(20),
  matchTimeMinute: integer("match_time_minute").notNull().default(0),
  timezoneOffsetMinutes: integer("timezone_offset_minutes").notNull().default(-60),
  allowDoubleHeader: boolean("allow_double_header").notNull().default(true),
  gracePeriodMinutes: integer("grace_period_minutes").notNull().default(15),
  roundWindowHours: integer("round_window_hours").notNull().default(24),
  currentRound: integer("current_round").notNull().default(0),
  reigningKingName: text("reigning_king_name"),
  reigningKingUsername: text("reigning_king_username"),
  championPlayerId: uuid("champion_player_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Joueurs inscrits à une Ligue des Challengers.
 */
export const challengerPlayers = pgTable(
  "challenger_player",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leagueId: uuid("league_id")
      .notNull()
      .references(() => challengerLeagues.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    lichessUsername: text("lichess_username").notNull(),
    lichessUsernameDisplay: text("lichess_username_display").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("challenger_player_league_username_idx").on(
      table.leagueId,
      table.lichessUsername
    ),
  ]
);

/**
 * Journée planifiée d'une Ligue des Challengers (calendrier connu à l'avance).
 */
export const challengerRounds = pgTable(
  "challenger_round",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leagueId: uuid("league_id")
      .notNull()
      .references(() => challengerLeagues.id, { onDelete: "cascade" }),
    roundNumber: integer("round_number").notNull(),
    opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    graceEndsAt: timestamp("grace_ends_at", { withTimezone: true }).notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    status: matchStatusEnum("status").notNull().default("a_jouer"),
    challengesCreatedAt: timestamp("challenges_created_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("challenger_round_league_number_idx").on(
      table.leagueId,
      table.roundNumber
    ),
  ]
);

/**
 * Match individuel d'une journée de la Ligue des Challengers.
 */
export const challengerMatches = pgTable(
  "challenger_match",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leagueId: uuid("league_id")
      .notNull()
      .references(() => challengerLeagues.id, { onDelete: "cascade" }),
    roundId: uuid("round_id")
      .notNull()
      .references(() => challengerRounds.id, { onDelete: "cascade" }),
    roundNumber: integer("round_number").notNull(),
    whitePlayerId: uuid("white_player_id")
      .notNull()
      .references(() => challengerPlayers.id, { onDelete: "cascade" }),
    blackPlayerId: uuid("black_player_id")
      .notNull()
      .references(() => challengerPlayers.id, { onDelete: "cascade" }),
    lichessGameId: text("lichess_game_id").unique(),
    lichessUrl: text("lichess_url"),
    lichessStatus: text("lichess_status"),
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
    uniqueIndex("challenger_match_round_players_idx").on(
      table.roundId,
      table.whitePlayerId,
      table.blackPlayerId
    ),
  ]
);

/**
 * Duel pour le Trône opposant le Roi en titre au vainqueur de la Ligue des Challengers.
 * Format : 6 parties (alternance 3B/3N, arrêt anticipé à 3,5 pts) + Armageddon.
 */
export const throneDuels = pgTable("throne_duel", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  leagueId: uuid("league_id")
    .unique()
    .references(() => challengerLeagues.id, { onDelete: "set null" }),
  sourceTournamentId: uuid("source_tournament_id").references(
    () => tournaments.id,
    { onDelete: "set null" }
  ),
  kingDisplayName: text("king_display_name").notNull(),
  kingLichessUsername: text("king_lichess_username").notNull(),
  kingLichessUsernameDisplay: text("king_lichess_username_display").notNull(),
  challengerDisplayName: text("challenger_display_name").notNull(),
  challengerLichessUsername: text("challenger_lichess_username").notNull(),
  challengerLichessUsernameDisplay: text(
    "challenger_lichess_username_display"
  ).notNull(),
  clockLimitSeconds: integer("clock_limit_seconds").notNull(),
  clockIncrementSeconds: integer("clock_increment_seconds").notNull(),
  armageddonLimitSeconds: integer("armageddon_limit_seconds").notNull(),
  armageddonIncrementSeconds: integer("armageddon_increment_seconds").notNull(),
  rated: boolean("rated").notNull().default(false),
  roundWindowHours: integer("round_window_hours").notNull().default(48),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  status: duelStatusEnum("status").notNull().default("en_attente"),
  winnerSide: text("winner_side"), // "king" | "challenger"
  winnerDisplayName: text("winner_display_name"),
  winnerLichessUsername: text("winner_lichess_username"),
  winnerLichessUsernameDisplay: text("winner_lichess_username_display"),
  crownedAt: timestamp("crowned_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Parties Lichess individuelles d'un Duel pour le Trône (1 à 6 + Armageddon n°7).
 */
export const throneDuelGames = pgTable(
  "throne_duel_game",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    duelId: uuid("duel_id")
      .notNull()
      .references(() => throneDuels.id, { onDelete: "cascade" }),
    gameNumber: integer("game_number").notNull(),
    isArmageddon: boolean("is_armageddon").notNull().default(false),
    whiteSide: text("white_side").notNull(), // "king" | "challenger"
    blackSide: text("black_side").notNull(), // "king" | "challenger"
    lichessGameId: text("lichess_game_id").unique(),
    lichessUrl: text("lichess_url"),
    lichessStatus: text("lichess_status"),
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
    uniqueIndex("throne_duel_game_number_idx").on(
      table.duelId,
      table.gameNumber
    ),
  ]
);

/**
 * Paramètres globaux du Club d'échecs de l'EPAC (code d'accès, visibilité, WhatsApp).
 */
export const clubSettings = pgTable("club_setting", {
  key: text("key").primaryKey(), // "global"
  clubAccessCode: text("club_access_code"),
  communityPublicRead: boolean("community_public_read").notNull().default(false),
  whatsappGroupUrl: text("whatsapp_group_url"),
  whatsappChannelUrl: text("whatsapp_channel_url"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Parties d'échecs partagées par les membres (Lichess, Chess.com, PGN).
 */
export const sharedGames = pgTable("shared_game", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  sourcePlatform: text("source_platform").notNull(), // "lichess" | "chesscom" | "pgn"
  gameUrl: text("game_url"),
  pgn: text("pgn").notNull(),
  whitePlayer: text("white_player").notNull(),
  blackPlayer: text("black_player").notNull(),
  result: text("result").notNull().default("*"),
  eventContext: text("event_context"),
  notes: text("notes"),
  authorName: text("author_name").notNull(),
  authorPseudo: text("author_pseudo").notNull(),
  isAdminAuthor: boolean("is_admin_author").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Articles / publications du blog communautaire du club (façon Reddit).
 */
export const blogPosts = pgTable("blog_post", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  category: text("category").notNull(), // "actualites" | "analyse" | "tournois" | "club" | "autre"
  content: text("content").notNull(),
  externalUrl: text("external_url"),
  pgn: text("pgn"),
  authorName: text("author_name").notNull(),
  authorPseudo: text("author_pseudo").notNull(),
  isAdminAuthor: boolean("is_admin_author").notNull().default(false),
  pinned: boolean("pinned").notNull().default(false),
  voteScore: integer("vote_score").notNull().default(1),
  commentCount: integer("comment_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Votes des membres sur les publications du blog (1 vote par membre et par publication).
 */
export const blogVotes = pgTable(
  "blog_vote",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => blogPosts.id, { onDelete: "cascade" }),
    voterKey: text("voter_key").notNull(),
    value: integer("value").notNull(), // 1 ou -1
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("blog_vote_post_voter_idx").on(table.postId, table.voterKey),
  ]
);

/**
 * Commentaires et réponses imbriquées sous les publications du blog.
 */
export const blogComments = pgTable("blog_comment", {
  id: uuid("id").defaultRandom().primaryKey(),
  postId: uuid("post_id")
    .notNull()
    .references(() => blogPosts.id, { onDelete: "cascade" }),
  parentId: uuid("parent_id"),
  authorName: text("author_name").notNull(),
  authorPseudo: text("author_pseudo").notNull(),
  isAdminAuthor: boolean("is_admin_author").notNull().default(false),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Messages du tchat interactif du Club d'échecs de l'EPAC.
 */
export const chatMessages = pgTable("chat_message", {
  id: uuid("id").defaultRandom().primaryKey(),
  authorName: text("author_name").notNull(),
  authorPseudo: text("author_pseudo").notNull(),
  isAdminAuthor: boolean("is_admin_author").notNull().default(false),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
