import { jsonb, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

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

export type PlayerProfile = typeof playerProfiles.$inferSelect;
export type GameMatch = typeof gameMatches.$inferSelect;
export type ShopInventoryItem = typeof shopInventory.$inferSelect;