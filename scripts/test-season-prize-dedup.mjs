/**
 * OPT-5 — season prize dedup regression test (REL-006, option (a)).
 *
 * The settleSeasonPrizes dedup key is the reason string
 * `جایزه تورنمنت ${season.id} رتبه ${rank}` — built from the STABLE season id
 * (season-YYYY-Wnn / festival-YYYY-key), never from the season title. This
 * test proves the two properties the OPT-5 prompt asked for, against the
 * shipped implementation (no meta column — see the OPT-5 stop-condition
 * report):
 *
 * 1. SETTLE ONCE → PAID. A past-end season with seeded tournament entries
 *    pays each ranked player exactly TOURNAMENT_PRIZES[rank] coins and
 *    records exactly one transaction per player with the Persian reason.
 * 2. SETTLE AGAIN AFTER A "RESTART" WITH A MUTATED TITLE → NO DOUBLE PAY.
 *    Phase 2 runs in a FRESH process (settledSeasons/tournamentCache/
 *    player caches all empty — exactly like a server restart) against the
 *    same database, with the same season id but a renamed title/accent. The
 *    durable player_transactions dedup must hold: same single transaction,
 *    unchanged balances.
 *
 * The probe owns its database: it drops + recreates + migrates a fresh
 * `hokm` database first. Run: node scripts/test-season-prize-dedup.mjs
 */
import { execSync, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const apiDir = path.join(repo, "artifacts/api-server");
const DB_URL = process.env.HOKM_TEST_DATABASE_URL ?? "postgres://hokm:hokm@localhost:5432/hokm";
const OUT_DIR = path.join(apiDir, ".opt5-probe");
const SEASON_ID = "season-2026-W41";

let failed = 0;
const check = (label, condition) => {
  console.log(`  ${condition ? "✓" : "✗"} ${label}`);
  if (!condition) failed += 1;
};

// The bundled probe entry. PHASE drives behavior; the two phases run as TWO
// separate node processes so module state (settledSeasons, caches) is fresh
// in phase 2 — the restart simulation.
const ENTRY = `
import { settleSeasonPrizes, TOURNAMENT_PRIZES, transactionsFor } from "../src/lib/economy";
import { saveTournamentEntry, persistencePool, initPersistence } from "../src/lib/persistence";
import { playerStore } from "../src/auth/players";
import type { Season } from "../src/lib/economy";

const SEASON_ID = ${JSON.stringify(SEASON_ID)};
const season = (title: string, accent: string): Season => ({
  id: SEASON_ID,
  title,
  startsAt: new Date(Date.now() - 8 * 86400_000).toISOString(),
  endsAt: new Date(Date.now() - 3600_000).toISOString(), // past-end → settleable
  accent,
  eventTitle: null,
  eventMultiplier: 1,
});

const txCount = async (playerId: string) => {
  const pool = persistencePool();
  const r = await pool.query<{ n: string }>(
    "SELECT count(*)::text AS n FROM player_transactions WHERE player_id = $1", [playerId]);
  return Number(r.rows[0].n);
};

const txReasons = async (playerId: string) => {
  const pool = persistencePool();
  const r = await pool.query<{ reason: string }>(
    "SELECT reason FROM player_transactions WHERE player_id = $1 ORDER BY created_at", [playerId]);
  return r.rows.map((row) => row.reason);
};

async function main() {
  await initPersistence(); // connect the pool (server boot does this; probes must)
  const phase = process.env.OPT5_PHASE;
  const resolvePlayer = (id: string) => playerStore.get(id);

  if (phase === "settle") {
    const p1 = await playerStore.createGuest("پیمان تست یک");
    const p2 = await playerStore.createGuest("پیمان تست دو");
    await saveTournamentEntry({ playerId: p1.id, seasonId: SEASON_ID, points: 300, joinedAt: new Date().toISOString() });
    await saveTournamentEntry({ playerId: p2.id, seasonId: SEASON_ID, points: 200, joinedAt: new Date().toISOString() });

    const before1 = (await playerStore.get(p1.id))!.coins;
    const before2 = (await playerStore.get(p2.id))!.coins;

    await settleSeasonPrizes(season("فصل آلفا", "gold"), resolvePlayer);

    const after1 = (await playerStore.get(p1.id))!.coins;
    const after2 = (await playerStore.get(p2.id))!.coins;

    // In-process re-settle: the settledSeasons guard must early-return.
    await settleSeasonPrizes(season("فصل آلفا", "gold"), resolvePlayer);

    const reAfter1 = (await playerStore.get(p1.id))!.coins;
    const reasons1 = await txReasons(p1.id);
    const reasons2 = await txReasons(p2.id);

    console.log("RESULT:" + JSON.stringify({
      p1Id: p1.id, p2Id: p2.id,
      before1, after1, reAfter1, before2, after2,
      count1: await txCount(p1.id), count2: await txCount(p2.id),
      reasons1, reasons2,
      prizes: TOURNAMENT_PRIZES,
    }));
  } else if (phase === "resettle") {
    const p1Id = process.env.OPT5_P1!;
    const p2Id = process.env.OPT5_P2!;
    const before1 = (await playerStore.get(p1Id))!.coins;
    const before2 = (await playerStore.get(p2Id))!.coins;

    // Same season id, MUTATED cosmetics (title + accent) — the exact
    // scenario OPT-5 worried about.
    await settleSeasonPrizes(season("فصل بتا — نام‌گذاری مجدد", "crimson"), resolvePlayer);

    const after1 = (await playerStore.get(p1Id))!.coins;
    const after2 = (await playerStore.get(p2Id))!.coins;
    console.log("RESULT:" + JSON.stringify({
      before1, after1, before2, after2,
      count1: await txCount(p1Id), count2: await txCount(p2Id),
      reasons1: await txReasons(p1Id), reasons2: await txReasons(p2Id),
    }));
  } else {
    throw new Error("OPT5_PHASE missing");
  }
  process.exit(0);
}
main().catch((err) => { console.error(err); process.exit(1); });
`;

console.log("stage 0: fresh database");
execSync(`PGPASSWORD=hokm dropdb -U hokm -h localhost --if-exists hokm`, { stdio: "pipe" });
execSync(`PGPASSWORD=hokm createdb -U hokm -h localhost hokm`, { stdio: "pipe" });
execSync(`DATABASE_URL=${DB_URL} pnpm --filter ./artifacts/api-server run migrate`, { stdio: "pipe", cwd: repo });

console.log("stage 1: bundling the probe");
const requireFromApi = createRequire(path.join(apiDir, "package.json"));
const { build } = requireFromApi("esbuild");
const fs = await import("node:fs");
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "entry.ts"), ENTRY);
await build({
  entryPoints: [path.join(OUT_DIR, "entry.ts")],
  outfile: path.join(OUT_DIR, "opt5-probe.cjs"),
  platform: "node",
  bundle: true,
  format: "cjs",
  logLevel: "silent",
  external: ["*.node", "pg-native", "pino", "pino-pretty", "thread-stream"],
});

const runPhase = (extraEnv) => {
  let stdout;
  try {
    stdout = execFileSync("node", ["--enable-source-maps", path.join(OUT_DIR, "opt5-probe.cjs")], {
      cwd: apiDir,
      encoding: "utf8",
      env: {
        ...process.env,
        // GOTCHA: overwrite (never inherit) the platform DATABASE_URL
        // (host "base") or the probe silently tests in-memory mode.
        DATABASE_URL: DB_URL,
        NODE_ENV: "development",
        SESSION_SECRET: "opt5-test-secret-16chars-min",
        ...extraEnv,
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
  return JSON.parse(line.slice("RESULT:".length));
};

console.log("stage 2: phase 1 — first settlement (in-process)");
const a = runPhase({ OPT5_PHASE: "settle" });
console.log("stage 3: phase 2 — fresh process, mutated title (restart simulation)");
const b = runPhase({ OPT5_PHASE: "resettle", OPT5_P1: a.p1Id, OPT5_P2: a.p2Id });

console.log("assertions");
check(`phase 1 non-empty seed (2 guests created)`, Boolean(a.p1Id && a.p2Id));
check(`rank 1 paid exactly ${a.prizes[0]} coins`, a.after1 - a.before1 === a.prizes[0]);
check(`rank 2 paid exactly ${a.prizes[1]} coins`, a.after2 - a.before2 === a.prizes[1]);
check(`rank 1 has exactly one transaction`, a.count1 === 1);
check(`rank 2 has exactly one transaction`, a.count2 === 1);
check(`rank 1 reason is the Persian id-based key`,
  a.reasons1[0] === `جایزه تورنمنت ${SEASON_ID} رتبه 1`);
check(`rank 2 reason is the Persian id-based key`,
  a.reasons2[0] === `جایزه تورنمنت ${SEASON_ID} رتبه 2`);
check(`same-process re-settle paid nothing extra`, a.reAfter1 === a.after1);

check(`restart + mutated title: rank 1 balance unchanged`, b.after1 === b.before1);
check(`restart + mutated title: rank 2 balance unchanged`, b.after2 === b.before2);
check(`restart + mutated title: still exactly one transaction each`, b.count1 === 1 && b.count2 === 1);
check(`reason never embedded the mutated title`,
  !b.reasons1[0].includes("بتا") && !b.reasons2[0].includes("نام‌گذاری"));
check(`reason survived the restart unchanged`, b.reasons1[0] === a.reasons1[0]);
check(`balances from phase 1 persisted into the "restarted" process`, b.before1 === a.after1);

console.log(failed === 0 ? "RESULT: OPT-5 DEDUP TEST PASSED ✅" : `RESULT: ${failed} CHECKS FAILED ❌`);
process.exit(failed === 0 ? 0 : 1);
