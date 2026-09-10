import { index, jsonb, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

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

export const playerRewards = pgTable("player_rewards", {
  playerId: text("player_id").primaryKey(),
  day: integer("day").notNull().default(1),
  claimedDate: text("claimed_date").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PlayerProfile = typeof playerProfiles.$inferSelect;
export type PlayerSession = typeof playerSessions.$inferSelect;
export type GameMatch = typeof gameMatches.$inferSelect;
export type ShopInventoryItem = typeof shopInventory.$inferSelect;
export type GameRoom = typeof gameRooms.$inferSelect;
export type RoomMember = typeof roomMembers.$inferSelect;
export type PlayerReward = typeof playerRewards.$inferSelect;
