import { env } from "./lib/env";
/**
 * Standalone schema migration entry point.
 *
 * Applies the generated Drizzle migrations (lib/db/drizzle → dist/drizzle at
 * build time) against DATABASE_URL. Runs before the API starts:
 *
 *   pnpm --filter @workspace/api-server run migrate
 *
 * Behavior:
 * - production without DATABASE_URL  → fatal, exit 1
 * - dev without DATABASE_URL         → skip silently (in-memory mode)
 * - unreachable database / bad SQL   → fatal, exit 1 (never start on a
 *                                       half-migrated schema)
 */
import { logger } from "./lib/logger";

const isProduction = env.isProduction;

async function main() {
  if (!env.databaseUrl) {
    if (isProduction) {
      logger.error(
        "MIGRATION ABORTED: DATABASE_URL is not set in production. " +
          "The API requires Postgres persistence — set DATABASE_URL to a " +
          "connection string (e.g. Neon free tier) and redeploy. " +
          "| اتصال به دیتابیس در پروداکشن الزامی است.",
      );
      process.exit(1);
    }
    logger.info("DATABASE_URL not set; skipping schema migration (in-memory dev mode)");
    return;
  }

  const database = await import("@workspace/db");
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const migrationsFolder = new URL("./drizzle", import.meta.url).pathname;

  await migrate(database.db, { migrationsFolder });
  logger.info({ migrationsFolder }, "Schema migrations applied");

  // TEMP VERIFICATION (removed in the next commit): prove the owner comp from
  // migration 0020 actually landed on the account.
  try {
    const check = await database.pool.query(
      `select p.public_id, p.display_name, p.equipped_card_deck,
              exists (select 1 from shop_inventory i where i.player_id = p.id and i.item_id = 'deck-achaemenid') as owns_deck
         from player_profiles p where p.public_id = '10000027'`,
    );
    logger.info({ compCheck: check.rows }, "COMP-CHECK");
  } catch (error) {
    logger.error({ err: error }, "COMP-CHECK failed");
  }

  await database.pool.end();
  // Defensive: guarantee the process terminates even if some transitive
  // module ever leaves a handle open — the CMD chain must advance to the
  // API server. (Verified locally: pool.end() alone exits in 0.2s.)
  process.exit(0);
}

main().catch((error) => {
  logger.error(
    { err: error },
    "Migration failed — the API refuses to start until the schema applies cleanly. " +
      "Check DATABASE_URL and run `pnpm --filter @workspace/api-server run migrate` manually.",
  );
  process.exit(1);
});
