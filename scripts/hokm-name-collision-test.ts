/**
 * REM-005 (BUG-002/SEC-005/TEST-002): HokmTestXXXXX uniqueness survives
 * restarts; the suffix RNG is crypto.randomInt. Standalone in-process test
 * against the local Postgres — deterministic via the injectable RNG seam
 * (PlayerStore's nameRng), no Math.random patching.
 *
 * Run from repo root (pg must be up). The runtime deps (pg lives in
 * lib/db/node_modules, pino/zod in api-server's) resolve from a scratch dir
 * of symlinks; workspace TS sources are bundled inline:
 * rm -rf tmp-name-test && mkdir -p tmp-name-test/node_modules
 * for pkg in pino pino-pretty pino-http zod drizzle-orm; do ln -s "$(realpath artifacts/api-server/node_modules/$pkg)" tmp-name-test/node_modules/$pkg; done
 * ln -s "$(realpath lib/db/node_modules/pg)" tmp-name-test/node_modules/pg
 * artifacts/api-server/node_modules/esbuild/bin/esbuild scripts/hokm-name-collision-test.ts \
 *   --bundle --platform=node --format=esm --external:pg --external:zod --external:drizzle-orm --external:drizzle-zod --external:pino --external:pino-pretty \
 *   --outfile=tmp-name-test/hokm-name-check.mjs
 * node tmp-name-test/hokm-name-check.mjs ; rm -rf tmp-name-test
 */
import assert from "node:assert/strict";

// GOTCHA: the sandbox platform exports its own DATABASE_URL (host "base") —
// overwrite BEFORE the persistence/env modules load, not ??=.
process.env.DATABASE_URL = "postgres://hokm:hokm@localhost:5432/hokm";

const { initPersistence, profileExistsByDisplayName } = await import(
  "../artifacts/api-server/src/lib/persistence"
);
const { PlayerStore } = await import("../artifacts/api-server/src/auth/players");

/** Deterministic RNG that replays a fixed sequence of suffix digits. */
const queuedRng = (digits: number[]): { rng: () => number; calls: () => number } => {
  let i = 0;
  return { rng: () => digits[Math.min(i++, digits.length - 1)], calls: () => i };
};

async function main(): Promise<void> {
  const dbReady = await initPersistence();
  assert.ok(dbReady, "test requires the local Postgres (dev DB must be reachable)");
  const seedBase = Date.now() % 1_000_000;

  // 1. First login (store A): candidate 1 accepted — DB and cache are empty.
  const rngA = queuedRng([1]);
  const storeA = new PlayerStore(rngA.rng);
  const first = await storeA.upsertTelegramUser({ id: 900_001 + seedBase, first_name: "الف" });
  assert.equal(first.isNew, true);
  assert.equal(first.player.displayName, "HokmTest00001");
  assert.equal(first.suggestedName, "الف");
  console.log(`PASS  first account issued HokmTest00001 (candidate 1 free)`);

  // Persisted-profile check really reads the DB (not just the warm cache).
  assert.equal(await profileExistsByDisplayName("HokmTest00001"), true);
  assert.equal(await profileExistsByDisplayName("HokmTest99999"), false);
  console.log("PASS  profileExistsByDisplayName: true for persisted, false for free name");

  // 2. RESTART SIMULATION (BUG-002/TEST-002): a SECOND PlayerStore with a
  //    COLD cache (post-reboot state) but the DB still holds HokmTest00001.
  //    Old code (in-memory check only) would hand out HokmTest00001 again.
  const rngB = queuedRng([1, 2]);
  const storeB = new PlayerStore(rngB.rng);
  const second = await storeB.upsertTelegramUser({ id: 900_002 + seedBase, first_name: "دو" });
  assert.equal(second.player.displayName, "HokmTest00002", "cold-cache restart must reject the persisted name");
  assert.notEqual(second.player.displayName, first.player.displayName);
  assert.equal(rngB.calls(), 2, "the colliding candidate consumed exactly one retry");
  console.log(`PASS  restart collision avoided: candidate 1 rejected from DB, issued ${second.player.displayName}`);

  // 3. Warm-cache rejection still works: the second upsert on the SAME
  //    store must reject the name the first upsert just cached.
  const rngC = queuedRng([3, 3, 4]);
  const storeC = new PlayerStore(rngC.rng);
  const third = await storeC.upsertTelegramUser({ id: 900_003 + seedBase, first_name: "سه" });
  assert.equal(third.player.displayName, "HokmTest00003");
  const fourth = await storeC.upsertTelegramUser({ id: 900_004 + seedBase, first_name: "چهار" });
  assert.equal(fourth.player.displayName, "HokmTest00004", "warm cache must reject its own names too");
  assert.equal(rngC.calls(), 3, "cache rejection consumed one retry");
  console.log(`PASS  warm-cache collision avoided: issued ${third.player.displayName} then ${fourth.player.displayName}`);

  // 4. Existing accounts are never renamed: re-login returns the same name.
  const again = await storeA.upsertTelegramUser({ id: 900_001 + seedBase, first_name: "الف" });
  assert.equal(again.isNew, false);
  assert.equal(again.player.displayName, "HokmTest00001");
  console.log("PASS  re-login keeps the existing name (never renamed)");

  // 5. Exhaustion: every candidate blocked in the DB -> deterministic
  //    timestamp fallback (retry cap 12 preserved).
  const rngD = queuedRng([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  const storeD = new PlayerStore(rngD.rng);
  const fifth = await storeD.upsertTelegramUser({ id: 900_005 + seedBase, first_name: "پنج" });
  assert.match(fifth.player.displayName, /^HokmTest\d{5}$/, "fallback keeps the HokmTestXXXXX format");
  assert.notEqual(fifth.player.displayName, "HokmTest00001");
  assert.equal(rngD.calls(), 12, "exactly the 12-retry cap was spent before the fallback");
  console.log(`PASS  retry cap held; deterministic fallback issued ${fifth.player.displayName}`);

  // (No explicit cleanup: the dev DB is recreated fresh before smoke runs;
  // scenario 1 requires an empty HokmTest00001 anyway.)
  console.log("\nHOKM NAME COLLISION TESTS: 5 passed, 0 failed");
}

main().catch((error) => {
  console.error("HOKM NAME COLLISION TESTS: FAILED —", error);
  process.exit(1);
});
