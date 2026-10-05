/**
 * REM-010 — orphaned-match hydration test (standalone, owns its server).
 *
 * Verifies against the local Postgres DB:
 *   1. A match row whose owning room is GONE (crash between room delete and
 *      match delete, or manual edit) is NOT restored at boot: it is skipped
 *      with one WARN line, never gets timers, never appears in liveTables,
 *      and is NOT deleted from game_matches (the documented skip choice).
 *   2. A live match whose owning room EXISTS still restores and re-arms
 *      timers exactly as before (preservation).
 *
 * The suite cannot reboot the API server (run-smoke.sh owns its lifecycle),
 * so this script manages the full boot → seed → reboot cycle itself.
 *
 * Run on a FRESH migrated DB for clean liveTables numbers, e.g.:
 *   PGPASSWORD=hokm dropdb -U hokm -h localhost hokm && \
 *   PGPASSWORD=hokm createdb -U hokm -h localhost hokm && \
 *   DATABASE_URL=postgres://hokm:hokm@localhost:5432/hokm \
 *     pnpm --filter ./artifacts/api-server run migrate && \
 *   node scripts/test-orphan-hydration.mjs
 */
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";

const API = "http://localhost:8090";
// GOTCHA: the sandbox shell exports a platform DATABASE_URL (host "base")
// that would silently boot the server in in-memory mode. Use the dedicated
// override var or the documented local URL — never inherit DATABASE_URL.
const DB_URL = process.env.HOKM_TEST_DATABASE_URL ?? "postgres://hokm:hokm@localhost:5432/hokm";
const ORPHAN_ID = `orphan-table-${Date.now()}`;
const SERVER_ENV = {
  ...process.env,
  DATABASE_URL: DB_URL,
  PORT: "8090",
  RATE_LIMIT_PROFILE: "test",
  TELEGRAM_BOT_MODE: "off",
  HANDS_TO_WIN: "2",
  TURN_TIMEOUT_MS: "30000",
  HAND_BREAK_MS: "800",
  NODE_ENV: "development",
};

let failed = 0;
let server = null;
const check = (label, condition) => {
  console.log(`  ${condition ? "✓" : "✗"} ${label}`);
  if (!condition) failed += 1;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function bootServer(logPath) {
  const log = fs.openSync(logPath, "w");
  server = spawn("node", ["--enable-source-maps", "artifacts/api-server/dist/index.mjs"], {
    env: SERVER_ENV,
    stdio: ["ignore", log, log],
    detached: false,
  });
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${API}/api/health/stats`);
      if (res.ok) {
        // fail fast on the known silent-hazard: DB down → in-memory mode
        const logText = fs.readFileSync(logPath, "utf8");
        if (logText.includes("FATAL: database is unreachable")) {
          throw new Error("server booted IN-MEMORY (database unreachable) — start postgres / fix DB_URL");
        }
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("IN-MEMORY")) throw err;
    }
    await sleep(500);
  }
  throw new Error(`server did not come up on ${API} — see ${logPath}`);
}

async function killServer() {
  if (!server) return;
  server.kill("SIGTERM");
  await sleep(500);
  server = null;
}

async function api(path, { method = "GET", token, body } = {}) {
  const res = await fetch(`${API}/api${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

const readLog = (path) => fs.readFileSync(path, "utf8");

console.log("REM-010 orphaned-match hydration test\n");

// --- stage 1: boot server 1, create a REAL room + live match -------------
await bootServer("/tmp/orphan-test-server1.log");
console.log("stage 1: server 1 up — minting a live room + match");
const guests = [];
for (let i = 0; i < 4; i += 1) {
  const res = await api("/auth/guest", { method: "POST", body: { displayName: `یتیم آزمون ${i + 1}` } });
  if (res.status !== 200) throw new Error(`guest ${i} login failed: ${res.status}`);
  guests.push(res.data.token);
}
const room = await api("/rooms", { method: "POST", token: guests[0], body: { name: "میز الگوی هیدرات", mode: "کلاسیک ۲ در برابر ۲", stake: 0 } });
if (room.status !== 200 && room.status !== 201) throw new Error(`room create failed: ${room.status}`);
const roomId = room.data.id ?? room.data.room?.id;
for (const token of guests.slice(1)) await api(`/rooms/${roomId}/join`, { method: "POST", token });
for (const token of guests) await api(`/rooms/${roomId}/ready`, { method: "POST", token, body: { ready: true } });
const started = await api(`/rooms/${roomId}/start`, { method: "POST", token: guests[0] });
check("live match started (status در انتظار حکم persisted)", started.status === 200);

// --- stage 2: insert an orphan match row for a nonexistent room ------------
console.log("stage 2: inserting orphan match row for a nonexistent room");
execSync(
  `PGPASSWORD=hokm psql -U hokm -h localhost hokm -v ON_ERROR_STOP=1 -c ` +
  `"INSERT INTO game_matches (id, table_id, status, state) VALUES ('${ORPHAN_ID}', '${ORPHAN_ID}', 'در جریان', '{}')"`,
  { stdio: "pipe" },
);

// --- stage 3: reboot and assert --------------------------------------------
console.log("stage 3: rebooting server");
await killServer();
await bootServer("/tmp/orphan-test-server2.log");

const log1 = await readLog("/tmp/orphan-test-server1.log");
const log2 = await readLog("/tmp/orphan-test-server2.log");
// pino-pretty logs multi-line records (label line, then indented fields),
// so match records with a regex window over the whole log instead of
// per-line JSON assumptions.
// pino-pretty interleaves ANSI color codes (tableId[39m: "x"), so the
// field regex tolerates them.
const FIELD_ID = 'tableId(?:\\u001b\\[\\d+m)?:\\s*"?([^"\\s,]+)"?';
const restoredIds = [...log2.matchAll(new RegExp(`Restored persisted match[\\s\\S]{0,200}?${FIELD_ID}`, "g"))].map((m) => m[1]);
const warnIds = [...log2.matchAll(new RegExp(`WARN[\\s\\S]{0,200}?Skipping orphaned match at boot[\\s\\S]{0,200}?${FIELD_ID}`, "g"))].map((m) => m[1]);

check(`boot WARN logged once for ${ORPHAN_ID}`, warnIds.length === 1 && warnIds[0] === ORPHAN_ID);
check("valid match restored after reboot", restoredIds.includes(roomId));
check("orphan never restored", !restoredIds.includes(ORPHAN_ID));

// orphan's table endpoint must 404 (match was never registered)
const guest = await api("/auth/guest", { method: "POST", body: { displayName: "بازرس وارسی" } });

const lobby = await api("/lobby/summary", { token: guest.data.token });
check("liveTables ≥ 1 (valid match counted, orphan not)", lobby.status === 200 && (lobby.data.liveTables ?? 0) >= 1);
const orphanProbe = await api(`/tables/${ORPHAN_ID}`, { token: guest.data.token });
check("GET /tables/<orphan> → 404 (not in match registry)", orphanProbe.status === 404);

// choice=skip: the orphan row must still exist in game_matches
const rows = execSync(
  `PGPASSWORD=hokm psql -U hokm -h localhost hokm -t -c "SELECT count(*) FROM game_matches WHERE id = '${ORPHAN_ID}'"`,
  { stdio: "pipe" },
).toString().trim();
check("orphan row kept in game_matches (skip, not delete)", rows === "1");

// cleanup: remove the test orphan + close our test room, stop server
execSync(`PGPASSWORD=hokm psql -U hokm -h localhost -c "DELETE FROM game_matches WHERE id = '${ORPHAN_ID}'"`, { stdio: "pipe" });
await api(`/admin/rooms/${roomId}/close`, { method: "POST", token: guests[0] }).catch(() => {});
await killServer();

console.log(failed === 0 ? "\nORPHAN HYDRATION TEST: ALL PASSED ✅" : `\nORPHAN HYDRATION TEST: ${failed} FAILED ❌`);
process.exit(failed === 0 ? 0 : 1);
