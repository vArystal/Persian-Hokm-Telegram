/**
 * Fresh-database verification for Hokm Arena.
 *
 * Checks that a database has every table the runtime expects (room, player,
 * match, economy, and moderation groups), after
 * `pnpm --filter @workspace/api-server run migrate` has been applied.
 *
 * Usage: DATABASE_URL=postgres://... node scripts/verify-db.mjs
 */
const API_SERVER_TABLES = [
  // player & sessions
  "player_profiles",
  "player_sessions",
  // rooms
  "game_rooms",
  "room_members",
  // matches
  "game_matches",
  "match_records",
  // economy
  "shop_inventory",
  "player_transactions",
  "player_rewards",
  "player_missions",
  "player_missions_weekly",
  "player_achievements",
  "player_notifications",
  "player_friends",
  "clans",
  "clan_members",
  "tournament_entries",
  // moderation
  "abuse_reports",
  "audit_logs",
];

const GROUPS = {
  player: ["player_profiles", "player_sessions"],
  room: ["game_rooms", "room_members"],
  match: ["game_matches", "match_records"],
  economy: [
    "shop_inventory",
    "player_transactions",
    "player_rewards",
    "player_missions",
    "player_missions_weekly",
    "player_achievements",
    "player_notifications",
    "player_friends",
    "clans",
    "clan_members",
    "tournament_entries",
  ],
  moderation: ["abuse_reports", "audit_logs"],
};

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}

// pg is a CJS package; resolve it from @workspace/db, which depends on it.
const { createRequire } = await import("node:module");
const dbRequire = createRequire(new URL("../lib/db/package.json", import.meta.url));
const { Client } = dbRequire("pg");

const client = new Client({ connectionString: url });
await client.connect();

const { rows } = await client.query(
  "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
);
const present = new Set(rows.map((row) => row.table_name));

let failed = false;
for (const [group, tables] of Object.entries(GROUPS)) {
  const missing = tables.filter((table) => !present.has(table));
  const icon = missing.length === 0 ? "✓" : "✗";
  console.log(`${icon} ${group}: ${tables.length - missing.length}/${tables.length} tables`);
  if (missing.length > 0) {
    console.error(`   missing: ${missing.join(", ")}`);
    failed = true;
  }
}

const missingAll = API_SERVER_TABLES.filter((table) => !present.has(table));
if (!failed) {
  console.log(
    `FRESH DATABASE VERIFIED ✅ — ${API_SERVER_TABLES.length}/${API_SERVER_TABLES.length} tables present`,
  );
}

await client.end();
process.exit(failed ? 1 : 0);
