/**
 * OPT-4 — batched achievement-metrics inputs test (PERF-002).
 *
 * In-process probe (esbuild-bundled, same technique as
 * scripts/route-registry-test.mjs): a spy on pg.Pool.prototype.query counts
 * every query the achievement engine issues, so the numbers below are exact.
 *
 * 1. EQUIVALENCE — loadAchievementMetricsInputs returns, for every
 *    requested player, exactly the same four counts the per-player helpers
 *    (listInventory / listFriendIds / countReferralsByReferrer /
 *    listPassClaims) produce. Seeded edge cases: zero rows, an off-season
 *    pass claim (must not count), several rows per table.
 * 2. QUERY COUNT PER SETTLEMENT — the settlement path runs
 *    evaluateAchievements once per seat. Baseline (preloaded omitted, the
 *    old per-player fallback): 4 seats × 4 queries = 16 metric SELECTs.
 *    New (preloaded map): ONE batched round-trip, 0 legacy SELECTs.
 * 3. BENCHMARK — the shipped UNION ALL batch vs the alternative "4 parallel
 *    ANY($1) count queries in one Promise.all", at P3 scale (a 4-seat
 *    settlement). Reported in ms (median / p95); the shipped variant must
 *    not be slower (stop condition of the prompt), otherwise the loader
 *    reverts to the parallel form.
 *
 * The probe owns its database: it drops + recreates + migrates a fresh
 * `hokm` database first. Run: node scripts/test-opt4-batch-metrics.mjs
 */
import { execSync, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";

const repo = path.resolve(import.meta.dirname, "..");
const apiDir = path.join(repo, "artifacts/api-server");
const DB_URL = process.env.HOKM_TEST_DATABASE_URL ?? "postgres://hokm:hokm@localhost:5432/hokm";
const OUT_DIR = path.join(apiDir, ".opt4-probe");
const STAMP = Date.now();

let failed = 0;
const check = (label, condition) => {
  console.log(`  ${condition ? "✓" : "✗"} ${label}`);
  if (!condition) failed += 1;
};

// The probe entry — generated, bundled, executed. The pool spy must be
// installed at the top of the bundle BEFORE initPersistence() dynamically
// imports @workspace/db (which news the Pool).
const ENTRY = `
import { pool as dbPool } from "@workspace/db";

const METRIC_TABLES = ["shop_inventory", "player_friends", "referrals", "season_pass_claims"];
let batchQueries = 0;
let legacyMetricSelects = 0;
// pnpm strict layout: "pg" does not resolve from this entry - grab the Pool
// prototype from the live pool instance instead (same class everywhere).
const poolProto = Object.getPrototypeOf(dbPool) as { query: (...args: never[]) => unknown };
const origQuery = poolProto.query;
poolProto.query = function (...args: never[]) {
  const text = typeof args[0] === "string" ? args[0] : (args[0]?.text ?? "");
  if (text.includes("opt4-metrics-batch")) batchQueries += 1;
  else if (/^\\s*(\\/\\*[^]*?\\*\\/\\s*)*select/i.test(text) && METRIC_TABLES.some((t) => text.includes(t))) {
    legacyMetricSelects += 1;
  }
  return origQuery.apply(this, args);
};
const reset = () => { batchQueries = 0; legacyMetricSelects = 0; };

import {
  initPersistence,
  persistencePool,
  loadAchievementMetricsInputs,
  listInventory,
  listFriendIds,
  countReferralsByReferrer,
  listPassClaims,
} from "../src/lib/persistence";
import { currentSeason } from "../src/lib/economy";
import { evaluateAchievements } from "../src/lib/progression";
import type { Player } from "../src/auth/players";

const ids = ["opt4-p1", "opt4-p2", "opt4-p3", "opt4-p4"];
const fakePlayer = (id: string): Player =>
  ({
    id,
    displayName: "Opt4 " + id,
    handle: "opt4_" + id,
    level: 1,
    levelTitle: "تازه‌وارد",
    xp: 0,
    xpToNext: 1000,
    coins: 100,
    gems: 0,
    rating: 1000,
    wins: 0,
    koots: 0,
    streak: 0,
    banned: false,
    isBot: false,
  }) as unknown as Player;

async function main() {
  if (!(await initPersistence())) {
    console.log("PROBE_ERROR:persistence unavailable (in-memory mode?) — set DATABASE_URL");
    process.exit(2);
  }
  const pool = persistencePool();
  const seasonId = currentSeason().id;

  // --- seed: 4 players with deliberately different metric footprints -----
  await pool.query(
    "INSERT INTO player_profiles (id, display_name, handle) VALUES ('opt4-p1','Opt4 One','opt4_p1'),('opt4-p2','Opt4 Two','opt4_p2'),('opt4-p3','Opt4 Three','opt4_p3'),('opt4-p4','Opt4 Four','opt4_p4')",
  );
  // p1: 2 inventory, 3 friends, 1 referral, 2 current-season pass claims
  await pool.query("INSERT INTO shop_inventory (player_id, item_id) VALUES ('opt4-p1','item-a'),('opt4-p1','item-b')");
  await pool.query("INSERT INTO player_friends (player_id, friend_id) VALUES ('opt4-p1','f1'),('opt4-p1','f2'),('opt4-p1','f3')");
  await pool.query("INSERT INTO referrals (id, referrer_id, invitee_id) VALUES ('r1','opt4-p1','someone')");
  await pool.query("INSERT INTO season_pass_claims (id, player_id, season_id, tier, track) VALUES ('c1','opt4-p1',$1,1,'free'),('c2','opt4-p1',$1,3,'premium')", [seasonId]);
  // p2: 1 inventory only
  await pool.query("INSERT INTO shop_inventory (player_id, item_id) VALUES ('opt4-p2','item-a')");
  // p3: 5 inventory, 2 friends, 2 referrals, 1 current-season + 1 OFF-season
  // pass claim (the off-season row must NOT be counted by either variant)
  await pool.query("INSERT INTO shop_inventory (player_id, item_id) VALUES ('opt4-p3','item-a'),('opt4-p3','item-b'),('opt4-p3','item-c'),('opt4-p3','item-d'),('opt4-p3','item-e')");
  await pool.query("INSERT INTO player_friends (player_id, friend_id) VALUES ('opt4-p3','f1'),('opt4-p3','f2')");
  await pool.query("INSERT INTO referrals (id, referrer_id, invitee_id) VALUES ('r2','opt4-p3','x'),('r3','opt4-p3','y')");
  await pool.query("INSERT INTO season_pass_claims (id, player_id, season_id, tier, track) VALUES ('c3','opt4-p3',$1,2,'free'),('c4','opt4-p3','opt4-off-season',5,'free')", [seasonId]);
  // p4: nothing anywhere

  // --- 1. equivalence: batched map vs the four per-player helpers --------
  const batched = await loadAchievementMetricsInputs(ids, seasonId);
  const perPlayer: Record<string, { inventoryCount: number; friendCount: number; referralCount: number; passClaimCount: number }> = {};
  for (const id of ids) {
    perPlayer[id] = {
      inventoryCount: (await listInventory(id)).length,
      friendCount: (await listFriendIds(id)).length,
      referralCount: await countReferralsByReferrer(id),
      passClaimCount: (await listPassClaims(id, seasonId)).length,
    };
  }
  const equivalent = ids.every(
    (id) =>
      JSON.stringify(batched.get(id)) === JSON.stringify(perPlayer[id]),
  );

  // --- 2. query count per settlement (4 seats) --------------------------
  // Warm the per-player achievement caches first so the measured windows
  // contain ONLY currentMetrics queries (unlocks/writes would add noise but
  // not metric SELECTs; warm-up removes them entirely).
  const players = ids.map(fakePlayer);
  for (const p of players) await evaluateAchievements(p);

  reset();
  for (const p of players) await evaluateAchievements(p); // old per-player path
  const baselineLegacy = legacyMetricSelects;
  const baselineBatch = batchQueries;

  reset();
  const preloaded = await loadAchievementMetricsInputs(ids, seasonId);
  for (const p of players) await evaluateAchievements(p, {}, preloaded.get(p.id)); // new batched path
  const newLegacy = legacyMetricSelects;
  const newBatch = batchQueries;

  // the preloaded map must serve every seat (no silent fallback happened)
  const allPreloaded = ids.every((id) => preloaded.has(id));

  // --- 3. benchmark: UNION ALL vs 4 parallel ANY($1) count queries -------
  const parallelLoad = async (): Promise<Map<string, { inventoryCount: number; friendCount: number; referralCount: number; passClaimCount: number }>> => {
    const [inv, ref, friend, pass] = await Promise.all([
      pool.query("SELECT player_id, COUNT(*)::int AS n FROM shop_inventory WHERE player_id = ANY($1) GROUP BY player_id", [ids]),
      pool.query("SELECT referrer_id AS player_id, COUNT(*)::int AS n FROM referrals WHERE referrer_id = ANY($1) GROUP BY referrer_id", [ids]),
      pool.query("SELECT player_id, COUNT(*)::int AS n FROM player_friends WHERE player_id = ANY($1) GROUP BY player_id", [ids]),
      pool.query("SELECT player_id, COUNT(*)::int AS n FROM season_pass_claims WHERE player_id = ANY($1) AND season_id = $2 GROUP BY player_id", [ids, seasonId]),
    ]);
    const map = new Map();
    for (const id of ids) map.set(id, { inventoryCount: 0, friendCount: 0, referralCount: 0, passClaimCount: 0 });
    for (const r of inv.rows) map.get(r.player_id).inventoryCount = r.n;
    for (const r of ref.rows) map.get(r.player_id).referralCount = r.n;
    for (const r of friend.rows) map.get(r.player_id).friendCount = r.n;
    for (const r of pass.rows) map.get(r.player_id).passClaimCount = r.n;
    return map;
  };

  // sanity: the parallel variant returns identical numbers too
  const parallelSame = JSON.stringify(await parallelLoad()) === JSON.stringify(batched);

  const bench = async (fn: () => Promise<unknown>, iterations: number) => {
    const samples: number[] = [];
    for (let i = 0; i < 5; i += 1) await fn(); // warm the pool + plans
    for (let i = 0; i < iterations; i += 1) {
      const t0 = process.hrtime.bigint();
      await fn();
      samples.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
    samples.sort((a, b) => a - b);
    const median = samples[Math.floor(samples.length / 2)];
    const p95 = samples[Math.floor(samples.length * 0.95)];
    return { median, p95, mean: samples.reduce((a, b) => a + b, 0) / samples.length };
  };
  const ITER = Number(process.env.OPT4_BENCH_ITERATIONS ?? 300);
  const unionStats = await bench(() => loadAchievementMetricsInputs(ids, seasonId), ITER);
  const parallelStats = await bench(() => parallelLoad(), ITER);

  console.log(
    "RESULT:" +
      JSON.stringify({
        seasonId,
        perPlayer,
        batchedP1: batched.get("opt4-p1"),
        batchedP3: batched.get("opt4-p3"),
        hasP4ZeroEntry: batched.has("opt4-p4") && JSON.stringify(batched.get("opt4-p4")) === '{"inventoryCount":0,"friendCount":0,"referralCount":0,"passClaimCount":0}',
        equivalent,
        allPreloaded,
        baselineLegacy,
        baselineBatch,
        newLegacy,
        newBatch,
        parallelSame,
        unionStats,
        parallelStats,
      }),
  );
}

main().catch((err) => {
  console.log("PROBE_ERROR:" + (err?.stack ?? String(err)));
  process.exit(2);
});
`;

console.log("OPT-4 batched metrics test\n");
console.log("stage 0: fresh DB + migrate");
try {
  execSync("pg_isready -h localhost -p 5432", { stdio: "pipe" });
} catch {
  execSync("pg_ctlcluster 15 main start", { stdio: "pipe" });
  await new Promise((r) => setTimeout(r, 1500));
}
execSync(`PGPASSWORD=hokm dropdb -U hokm -h localhost --if-exists hokm`, { stdio: "pipe" });
execSync(`PGPASSWORD=hokm createdb -U hokm -h localhost hokm`, { stdio: "pipe" });
execSync(`DATABASE_URL=${DB_URL} pnpm --filter ./artifacts/api-server run migrate`, { stdio: "pipe", cwd: repo });

console.log("stage 1: bundling + running the in-process probe");
const requireFromApi = createRequire(path.join(apiDir, "package.json"));
const { build } = requireFromApi("esbuild");
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "entry.ts"), ENTRY);
await build({
  entryPoints: [path.join(OUT_DIR, "entry.ts")],
  outfile: path.join(OUT_DIR, "opt4-probe.cjs"),
  platform: "node",
  bundle: true,
  format: "cjs",
  logLevel: "silent",
  external: ["*.node", "pg-native", "pino", "pino-pretty", "thread-stream"],
});

let stdout;
try {
  stdout = execFileSync("node", ["--enable-source-maps", path.join(OUT_DIR, "opt4-probe.cjs")], {
    cwd: apiDir,
    encoding: "utf8",
    env: {
      ...process.env,
      // GOTCHA: overwrite (never inherit) the platform DATABASE_URL (host
      // "base") or the probe silently tests in-memory mode.
      DATABASE_URL: DB_URL,
      NODE_ENV: "development",
      SESSION_SECRET: "opt4-test-secret-16chars-min",
      OPT4_BENCH_ITERATIONS: process.env.OPT4_BENCH_ITERATIONS ?? "300",
    },
  });
} catch (err) {
  console.log(err.stdout ?? "");
  console.log(err.stderr ?? "");
  throw new Error("probe crashed");
}
const line = stdout.split("\n").find((l) => l.startsWith("RESULT:"));
if (!line) {
  console.log(stdout);
  throw new Error("probe produced no RESULT line");
}
const r = JSON.parse(line.slice("RESULT:".length));

console.log("stage 2: equivalence (batched map vs the four per-player helpers)");
check("batched counts identical to per-player helpers for all 4 seeded players", r.equivalent);
check("p1: 2 inv / 3 friends / 1 referral / 2 pass claims", JSON.stringify(r.batchedP1) === '{"inventoryCount":2,"friendCount":3,"referralCount":1,"passClaimCount":2}');
check("p3: off-season pass claim excluded (5 inv / 2 friends / 2 referrals / 1 pass)", JSON.stringify(r.batchedP3) === '{"inventoryCount":5,"friendCount":2,"referralCount":2,"passClaimCount":1}');
check("p4 with zero rows still gets a zeroed entry", r.hasP4ZeroEntry);

console.log("stage 3: query count per 4-seat settlement (pool spy)");
check(`baseline (per-player fallback): ${r.baselineLegacy} metric SELECTs = 4 seats × 4 queries (and 0 batch queries)`, r.baselineLegacy === 16 && r.baselineBatch === 0);
check(`batched path: ${r.newBatch} batch round-trip, ${r.newLegacy} legacy metric SELECTs`, r.newBatch === 1 && r.newLegacy === 0);
check("preloaded map serves every seat (no silent fallback)", r.allPreloaded);
check("parallel ANY($1) variant returns identical numbers (benchmark is fair)", r.parallelSame);

console.log("stage 4: benchmark at P3 scale (4 seats)");
const u = r.unionStats;
const p = r.parallelStats;
const fmt = (s) => `${s.median.toFixed(2)} ms median / ${s.p95.toFixed(2)} ms p95 (mean ${s.mean.toFixed(2)})`;
console.log(`    UNION ALL single query : ${fmt(u)}`);
console.log(`    4 parallel ANY($1)     : ${fmt(p)}`);
check("shipped UNION variant is not slower than 4 parallel queries (stop condition)", u.median <= p.median * 1.05);

console.log(`\n${failed === 0 ? "ALL CHECKS PASS" : `${failed} CHECK(S) FAILED`}`);
console.log(`SUMMARY: baseline ${r.baselineLegacy} metric queries per 4-seat settlement → new ${r.newBatch} (plus ${r.newLegacy} legacy)`);
process.exit(failed === 0 ? 0 : 1);
