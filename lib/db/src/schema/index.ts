/**
 * NO FOREIGN KEYS — BY DESIGN.
 *
 * Not an oversight: GDPR player deletes must not cascade-destroy match
 * history, room membership, or abuse reports (historical rows carry
 * denormalized snapshots precisely so they survive profile deletion),
 * and DB-level cascades firing under the in-memory game-state layer
 * would produce ghost rooms and half-deleted matches.
 *
 * The cost is orphaned rows. They are swept explicitly, never by the
 * database: see docs/database-policy.md (§2) for the four orphan
 * categories, their guards, and the boot + hourly sweep cadence.
 */

import { uniqueIndex, index, jsonb, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

export const playerProfiles = pgTable("player_profiles", {
  id: text("id").primaryKey(),
  telegramId: text("telegram_id").unique(),
  displayName: text("display_name").notNull(),
  handle: text("handle").notNull(),
  level: integer("level").notNull().default(1),
  levelTitle: text("level_title").notNull().default("تازه‌وارد"),
  xp: integer("xp").notNull().default(0),
  xpToNext: integer("xp_to_next").notNull().default(1000),
  coins: integer("coins").notNull().default(0),
  gems: integer("gems").notNull().default(0),
  rating: integer("rating").notNull().default(1000),
  wins: integer("wins").notNull().default(0),
  koots: integer("koots").notNull().default(0),
  streak: integer("streak").notNull().default(0),
  banned: integer("banned").notNull().default(0),
  protected: integer("protected").notNull().default(0),
  /** Copyable 8-digit public id (sequence-assigned, unique). */
  publicId: text("public_id"),
  isBot: integer("is_bot").notNull().default(0),
  isFake: integer("is_fake").notNull().default(0),
  lastSeen: timestamp("last_seen", { withTimezone: true }),
  /** Bumped on logout/ban/recovery; tokens with a stale ver are rejected (finding #6). */
  sessionVersion: integer("session_version").notNull().default(0),
  equippedCardBack: text("equipped_card_back"),
  /** Card FACE deck cosmetic (the 52-card art), separate from the card back. */
  equippedCardDeck: text("equipped_card_deck"),
  equippedTable: text("equipped_table"),
  equippedFrame: text("equipped_frame"),
  equippedChatBubble: text("equipped_chat_bubble"),
  equippedKootEffect: text("equipped_koot_effect"),
  // Phase 26 cosmetic slots (table props / quick-phrase packs / profile banners)
  equippedTableProp: text("equipped_table_prop"),
  equippedPhrasePack: text("equipped_phrase_pack"),
  equippedBanner: text("equipped_banner"),
  // Phase 18 achievement counters (all default to a fresh profile's state)
  handsPlayed: integer("hands_played").notNull().default(0),
  matchesPlayed: integer("matches_played").notNull().default(0),
  hakemCount: integer("hakem_count").notNull().default(0),
  bestHakemStreak: integer("best_hakem_streak").notNull().default(0),
  perfectHands: integer("perfect_hands").notNull().default(0),
  perfectHakemHands: integer("perfect_hakem_hands").notNull().default(0),
  comebackWins: integer("comeback_wins").notNull().default(0),
  kootLosses: integer("koot_losses").notNull().default(0),
  chatMessages: integer("chat_messages").notNull().default(0),
  quickJoins: integer("quick_joins").notNull().default(0),
  nightHands: integer("night_hands").notNull().default(0),
  morningHands: integer("morning_hands").notNull().default(0),
  roomsCreated: integer("rooms_created").notNull().default(0),
  stakeWins: integer("stake_wins").notNull().default(0),
  rankedMatches: integer("ranked_matches").notNull().default(0),
  /** playerId -> hands won together as teammates. */
  partnerHandWins: jsonb("partner_hand_wins"),
  /** Phase 27 achievement counters. */
  handsWon: integer("hands_won").notNull().default(0),
  hakemWins: integer("hakem_wins").notNull().default(0),
  tricksPlayed: integer("tricks_played").notNull().default(0),
  quickPhrasesSent: integer("quick_phrases_sent").notNull().default(0),
  /** suit -> times the player declared that suit as hakem. */
  trumpDeclarations: jsonb("trump_declarations"),
  /** suit -> hands won while that suit was trump. */
  trumpHandWins: jsonb("trump_hand_wins"),
  /** Phase 19: stable referral code derived from the player id. */
  referralCode: text("referral_code").notNull().default(""),
  /** Phase 20: UI language preference (fa default, en). */
  locale: text("locale").notNull().default("fa"),
  /** Phase 24: VIP subscription expiry (ISO instant; null = never subscribed). */
  vipUntil: text("vip_until"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const gameMatches = pgTable("game_matches", {
  id: text("id").primaryKey(),
  tableId: text("table_id").notNull(),
  status: text("status").notNull(),
  state: jsonb("state").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const shopInventory = pgTable(
  "shop_inventory",
  {
    playerId: text("player_id").notNull(),
    itemId: text("item_id").notNull(),
    purchasedAt: timestamp("purchased_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    playerItem: primaryKey({ columns: [table.playerId, table.itemId] }),
  }),
);

export const gameRooms = pgTable("game_rooms", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  mode: text("mode").notNull(),
  stake: integer("stake").notNull().default(0),
  hostPlayerId: text("host_player_id").notNull(),
  status: text("status").notNull().default("در انتظار"),
  maxPlayers: integer("max_players").notNull().default(4),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  // --- Friends-room rewrite (2026-09-21) ------------------------------------
  /** FRIENDS (browsable lobby room) | QUICK_MATCH | RANKED (queue-internal). */
  roomType: text("room_type").notNull().default("FRIENDS"),
  /** PUBLIC = listed in the Friends Rooms browser; PRIVATE = code/link only. */
  visibility: text("visibility").notNull().default("PUBLIC"),
  /** Cryptographically random deep-link token (null for queue rooms). */
  joinToken: text("join_token"),
  /** Optional short description shown on room cards. */
  description: text("description").notNull().default(""),
  /** Last genuine user action; drives waiting/empty expiry. */
  lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
  /** Lifecycle deadline (waiting expiry / finished-room close). */
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  /** HOST | INACTIVITY_TIMEOUT | EMPTY_TIMEOUT | FINISHED_TIMEOUT | ADMIN. */
  closeReason: text("close_reason"),
});

export const roomMembers = pgTable(
  "room_members",
  {
    roomId: text("room_id").notNull(),
    playerId: text("player_id").notNull(),
    displayName: text("display_name").notNull(),
    seat: integer("seat").notNull(),
    ready: integer("ready").notNull().default(0),
    connected: integer("connected").notNull().default(1),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    roomPlayer: primaryKey({ columns: [table.roomId, table.playerId] }),
  }),
);

export const playerSessions = pgTable(
  "player_sessions",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id").notNull(),
    isGuest: integer("is_guest").notNull().default(0),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => ({
    playerIdx: index("player_sessions_player_idx").on(table.playerId),
  }),
);

export const matchRecords = pgTable(
  "match_records",
  {
    id: text("id").primaryKey(),
    tableId: text("table_id").notNull(),
    roomName: text("room_name").notNull(),
    mode: text("mode").notNull().default("کلاسیک"),
    code: text("code").notNull().default(""),
    bluePlayerIds: jsonb("blue_player_ids").notNull(),
    redPlayerIds: jsonb("red_player_ids").notNull(),
    playerNames: jsonb("player_names").notNull(),
    handsBlue: integer("hands_blue").notNull().default(0),
    handsRed: integer("hands_red").notNull().default(0),
    winner: text("winner").notNull(),
    seasonId: text("season_id").notNull().default("season-1"),
    ranked: integer("ranked").notNull().default(0),
    stakeCoins: integer("stake_coins").notNull().default(0),
    playLog: jsonb("play_log").notNull().default([]),
    playedAt: timestamp("played_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    playedAtIdx: index("match_records_played_at_idx").on(table.playedAt),
  }),
);

export const playerAchievements = pgTable(
  "player_achievements",
  {
    playerId: text("player_id").notNull(),
    achievementId: text("achievement_id").notNull(),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    playerAchievement: primaryKey({ columns: [table.playerId, table.achievementId] }),
  }),
);

export const playerMissions = pgTable("player_missions", {
  playerId: text("player_id").primaryKey(),
  date: text("date").notNull(),
  progress: jsonb("progress").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const playerNotifications = pgTable(
  "player_notifications",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id").notNull(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => ({
    playerIdx: index("player_notifications_player_idx").on(table.playerId),
  }),
);

export const playerPartnerships = pgTable(
  "player_partnerships",
  {
    // deterministic id for a sorted pair: psp-<a>__<b> (a < b lexicographically)
    id: text("id").primaryKey(),
    playerAId: text("player_a_id").notNull(),
    playerBId: text("player_b_id").notNull(),
    // "pending" (invite out, not accepted) | "active"
    status: text("status").notNull().default("pending"),
    invitedById: text("invited_by_id").notNull(),
    partnerRating: integer("partner_rating").notNull().default(1000),
    wins: integer("wins").notNull().default(0),
    losses: integer("losses").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    playerAIdx: index("player_partnerships_a_idx").on(table.playerAId),
    playerBIdx: index("player_partnerships_b_idx").on(table.playerBId),
  }),
);

// ---------------------------------------------------------------------------
// Phase 24: VIP + Season Pass
// ---------------------------------------------------------------------------

/** Season Pass progress: pass points earned within one season (ISO week). */
export const seasonPassProgress = pgTable(
  "season_pass_progress",
  {
    playerId: text("player_id").notNull(),
    seasonId: text("season_id").notNull(),
    points: integer("points").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.playerId, table.seasonId] }),
  }),
);

/** Claimed Season Pass tier rewards (track = "free" | "premium"). */
export const seasonPassClaims = pgTable(
  "season_pass_claims",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id").notNull(),
    seasonId: text("season_id").notNull(),
    tier: integer("tier").notNull(),
    track: text("track").notNull(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    uniqueClaim: uniqueIndex("season_pass_claims_unique").on(
      table.playerId,
      table.seasonId,
      table.tier,
      table.track,
    ),
    playerIdx: index("season_pass_claims_player_idx").on(table.playerId),
  }),
);

/** Players who unlocked the premium Season Pass track for a season. */
export const seasonPassPremium = pgTable(
  "season_pass_premium",
  {
    playerId: text("player_id").notNull(),
    seasonId: text("season_id").notNull(),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.playerId, table.seasonId] }),
  }),
);

export const playerFriends = pgTable(
  "player_friends",
  {
    playerId: text("player_id").notNull(),
    friendId: text("friend_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    playerFriend: primaryKey({ columns: [table.playerId, table.friendId] }),
  }),
);

export const playerMissionsWeekly = pgTable("player_missions_weekly", {
  playerId: text("player_id").primaryKey(),
  week: text("week").notNull().default(""),
  progress: jsonb("progress").notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const playerRewards = pgTable("player_rewards", {
  playerId: text("player_id").primaryKey(),
  day: integer("day").notNull().default(1),
  claimedDate: text("claimed_date").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Phase 19: lucky-wheel claims — one free spin per Tehran calendar day. */
export const wheelSpins = pgTable("wheel_spins", {
  playerId: text("player_id").primaryKey(),
  spinDate: text("spin_date").notNull(), // YYYY-MM-DD (Asia/Tehran)
  prizeCoins: integer("prize_coins").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Phase 19: successful referral redemptions — one row per invitee, ever. */
export const referrals = pgTable(
  "referrals",
  {
    id: text("id").primaryKey(),
    referrerId: text("referrer_id").notNull(),
    inviteeId: text("invitee_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    inviteeUnique: uniqueIndex("referrals_invitee_idx").on(table.inviteeId),
    referrerIdx: index("referrals_referrer_idx").on(table.referrerId),
  }),
);

export const playerTransactions = pgTable(
  "player_transactions",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id").notNull(),
    kind: text("kind").notNull(), // coins | gems
    delta: integer("delta").notNull(),
    reason: text("reason").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    playerIdx: index("player_transactions_player_idx").on(table.playerId, table.createdAt),
  }),
);

export const clans = pgTable("clans", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  badge: text("badge").notNull().default("🛡️"),
  description: text("description").notNull().default(""),
  leaderPlayerId: text("leader_player_id").notNull(),
  points: integer("points").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const clanMembers = pgTable(
  "clan_members",
  {
    clanId: text("clan_id").notNull(),
    playerId: text("player_id").notNull(),
    displayName: text("display_name").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.clanId, table.playerId] }),
    clanIdx: index("clan_members_clan_idx").on(table.clanId),
  }),
);

export const tournamentEntries = pgTable(
  "tournament_entries",
  {
    playerId: text("player_id").notNull(),
    seasonId: text("season_id").notNull(),
    points: integer("points").notNull().default(0),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.playerId, table.seasonId] }),
    seasonIdx: index("tournament_entries_season_idx").on(table.seasonId, table.points),
  }),
);

export const abuseReports = pgTable(
  "abuse_reports",
  {
    id: text("id").primaryKey(),
    reporterId: text("reporter_id").notNull(),
    targetType: text("target_type").notNull(), // player | room
    targetId: text("target_id").notNull(),
    reason: text("reason").notNull(),
    note: text("note").notNull().default(""),
    status: text("status").notNull().default("open"), // open | resolved
    resolution: text("resolution").notNull().default(""),
    resolvedBy: text("resolved_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => ({
    reporterIdx: index("abuse_reports_reporter_idx").on(table.reporterId, table.createdAt),
  }),
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull().default(""),
    targetId: text("target_id").notNull().default(""),
    meta: jsonb("meta").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    actorIdx: index("audit_logs_actor_idx").on(table.actorId, table.createdAt),
  }),
);

export type PlayerProfile = typeof playerProfiles.$inferSelect;
export type AbuseReport = typeof abuseReports.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
export type PlayerSession = typeof playerSessions.$inferSelect;
export type GameMatch = typeof gameMatches.$inferSelect;
export type ShopInventoryItem = typeof shopInventory.$inferSelect;
export type GameRoom = typeof gameRooms.$inferSelect;
export type RoomMember = typeof roomMembers.$inferSelect;
export type MatchRecord = typeof matchRecords.$inferSelect;
export type PlayerAchievement = typeof playerAchievements.$inferSelect;
export type PlayerMission = typeof playerMissions.$inferSelect;
export type PlayerNotification = typeof playerNotifications.$inferSelect;
export type PlayerFriend = typeof playerFriends.$inferSelect;
export type PlayerReward = typeof playerRewards.$inferSelect;
export type PlayerTransaction = typeof playerTransactions.$inferSelect;
export type PlayerMissionWeekly = typeof playerMissionsWeekly.$inferSelect;
export type Clan = typeof clans.$inferSelect;
export type ClanMember = typeof clanMembers.$inferSelect;
export type TournamentEntry = typeof tournamentEntries.$inferSelect;


// ---- Account identity providers (2026-09-17, spec §10) ----
// A Hokm account is the central entity; telegram/phone are pluggable
// authentication providers attached to it. telegram_user_id (numeric) is the
// permanent identity key; username/display fields are mutable metadata.
export const playerIdentities = pgTable("player_identities", {
  id: text("id").primaryKey(),
  playerId: text("player_id").notNull(),
  provider: text("provider").notNull(),
  providerKey: text("provider_key").notNull(),
  displayName: text("display_name"),
  meta: jsonb("meta").default({}).notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }).defaultNow().notNull(),
  createdDate: timestamp("created_date", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("player_identities_provider_key_uq").on(t.provider, t.providerKey),
  index("player_identities_player_idx").on(t.playerId),
]);

// Phone-verification challenges. code_hash only — never plaintext.
export const otpChallenges = pgTable("otp_challenges", {
  id: text("id").primaryKey(),
  playerId: text("player_id"),
  purpose: text("purpose").notNull(),
  phone: text("phone").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").default(0).notNull(),
  maxAttempts: integer("max_attempts").default(5).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdDate: timestamp("created_date", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [index("otp_challenges_phone_idx").on(t.purpose, t.phone)]);

// --- Ladder & Store (2026-09-21) -------------------------------------------

/** Manual/admin-assisted purchase requests (Stars fallback, TON, "contact admin"). */
export const purchaseRequests = pgTable("purchase_requests", {
  id: text("id").primaryKey(),
  requestCode: text("request_code").notNull().unique(),
  playerId: text("player_id").notNull(),
  telegramId: text("telegram_id"),
  displayName: text("display_name").notNull(),
  username: text("username").notNull().default(""),
  productKey: text("product_key").notNull(),
  productName: text("product_name").notNull(),
  category: text("category").notNull(),
  price: integer("price").notNull(),
  currency: text("currency").notNull(), // XTR | TON | MANUAL
  status: text("status").notNull().default("pending"), // pending|contacted|approved|completed|rejected|cancelled
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("purchase_requests_player_idx").on(t.playerId, t.createdAt)]);

/** Admin <-> user conversation threaded to a purchase request. */
export const purchaseRequestMessages = pgTable("purchase_request_messages", {
  id: text("id").primaryKey(),
  requestId: text("request_id").notNull(),
  sender: text("sender").notNull(), // user | admin
  text: text("text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("purchase_request_messages_request_idx").on(t.requestId, t.createdAt)]);

/** Idempotency ledger for weekly/monthly Top-5 ladder payouts (one row per period). */
export const ladderPayouts = pgTable("ladder_payouts", {
  periodKey: text("period_key").primaryKey(), // weekly-2026-W38 | monthly-2026-09
  periodType: text("period_type").notNull(), // weekly | monthly
  paidAt: timestamp("paid_at", { withTimezone: true }).notNull().defaultNow(),
  recipients: jsonb("recipients").notNull(), // [{ playerId, rank, coins, gems }]
});

// --- Telegram Stars payment ledger (2026-10-12 payment hardening) -------------
// One row per confirmed Stars charge. PRIMARY KEY on the Telegram charge id is
// the idempotency guard for successful_payment replays; status tracks the
// pending -> granted lifecycle and refunds/refund failures.
export const starPayments = pgTable("star_payments", {
  chargeId: text("telegram_payment_charge_id").primaryKey(),
  payerTelegramId: text("payer_telegram_id").notNull(),
  targetPlayerId: text("target_player_id").notNull(),
  payload: text("payload").notNull(),
  kind: text("kind").notNull(),
  itemId: text("item_id"),
  status: text("status").default("pending").notNull(),
  createdDate: timestamp("created_date", { withTimezone: true }).defaultNow().notNull(),
  refundedAt: timestamp("refunded_at", { withTimezone: true }),
}, (t) => [index("star_payments_target_player_idx").on(t.targetPlayerId)]);
export type StarPayment = typeof starPayments.$inferSelect;


export const newsItems = pgTable("news_items", {
  id: text("id").primaryKey(),
  text: text("text").notNull(),
  active: integer("active").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const priorityNews = pgTable("priority_news", {
  id: text("id").primaryKey(),
  text: text("text").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const activityEvents = pgTable("activity_events", {
  id: text("id").primaryKey(),
  category: text("category").notNull(),
  action: text("action").notNull(),
  playerId: text("player_id"),
  telegramId: text("telegram_id"),
  username: text("username"),
  ip: text("ip"),
  payload: jsonb("payload"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  categoryIdx: index("activity_events_category_idx").on(table.category),
  createdIdx: index("activity_events_created_idx").on(table.createdAt),
}));
