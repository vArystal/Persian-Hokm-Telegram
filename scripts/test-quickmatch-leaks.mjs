/**
 * REM-011 — quick-match leak tests (standalone, owns its server).
 *
 * Verifies the quickmatch queue invariants (REL-004):
 *   1. Matched-room pointers are cleared for every player when their room
 *      closes (admin force-close path), so status never points at a dead
 *      table.
 *   2. A player entering a fresh queue is not reported as still matched to
 *      the old room.
 *   3. Seating a player at ANY room (regular join) evicts their queue slot:
 *      they cannot be pulled into an auto-matched quick table while seated
 *      elsewhere.
 *   4. The casual play-with-bots offer flow still works (queue claim,
 *      matched pointer, cleanup on close).
 *
 * The server boots with a local bot token + ADMIN_IDS so the test can mint
 * an admin session (same pattern as scripts/test-timers.mjs).
 *
 * Run on a FRESH migrated DB (see the header of test-orphan-hydration.mjs):
 *   node scripts/test-quickmatch-leaks.mjs
 */
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import fs from "node:fs";

const API = "http://localhost:8090";
const BOT_TOKEN = "rem011-test-token";
const ADMIN_TG_ID = 700000001;
// GOTCHA: never inherit process.env.DATABASE_URL (platform 'base' host boots
// the server in-memory). Dedicated override var or the documented local URL.
const DB_URL = process.env.HOKM_TEST_DATABASE_URL ?? "postgres://hokm:hokm@localhost:5432/hokm";
const SERVER_ENV = {
  ...process.env,
  DATABASE_URL: DB_URL,
  PORT: "8090",
  RATE_LIMIT_PROFILE: "test",
  TELEGRAM_BOT_MODE: "off",
  TELEGRAM_BOT_TOKEN: BOT_TOKEN,
  ADMIN_IDS: String(ADMIN_TG_ID),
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
  });
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${API}/api/health/stats`);
      if (res.ok) {
        const logText = fs.readFileSync(logPath, "utf8");
        if (logText.includes("FATAL: database is unreachable")) {
          throw new Error("server booted IN-MEMORY (database unreachable) — check DB_URL");
        }
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("IN-MEMORY")) throw err;
    }
    await sleep(500);
  }
  throw new Error(`server did not come up on ${API}`);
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

async function loginGuest(name) {
  const res = await api("/auth/guest", { method: "POST", body: { displayName: name } });
  if (res.status !== 200) throw new Error(`guest login failed: ${res.status}`);
  return res.data.token;
}

function buildInitData(user) {
  const params = new URLSearchParams();
  params.set("auth_date", String(Math.floor(Date.now() / 1000) - 10));
  params.set("query_id", `rem011-${Date.now()}`);
  params.set("user", JSON.stringify(user));
  const pairs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort();
  const secretKey = createHmac("sha256", BOT_TOKEN).update("WebAppData").digest();
  const hash = createHmac("sha256", secretKey).update(pairs.join("\n")).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

async function loginAdmin() {
  const res = await api("/auth/telegram", {
    method: "POST",
    body: { initData: buildInitData({ id: ADMIN_TG_ID, first_name: "مدیر آزمون", username: "rem011_admin" }) },
  });
  if (res.status !== 200) throw new Error(`admin login failed: ${res.status}`);
  return res.data.token;
}

const queueStatus = async (token) => (await api("/quick-match/status", { token })).data;

console.log("REM-011 quick-match leak tests\n");
await bootServer("/tmp/rem011-server.log");
const admin = await loginAdmin();

// --- test 1: matched pointers cleared when the room closes -----------------
console.log("test 1: matched pointers cleared on room close");
const four = [];
for (let i = 0; i < 4; i += 1) four.push(await loginGuest(`صف‌نشین آزمون ${i + 1}`));
for (const token of four) {
  const res = await api("/quick-match/join", { method: "POST", token });
  if (res.status !== 200) throw new Error(`queue join failed: ${res.status}`);
}
const s0 = await queueStatus(four[0]);
check("4th joiner auto-matched into a room", s0.inQueue === false && !!s0.roomId);
const roomId1 = s0.roomId;
check("all four matched to the same room",
  (await Promise.all(four.map((t) => queueStatus(t)))).every((s) => s.roomId === roomId1 && s.inQueue === false));

const close1 = await api(`/admin/rooms/${roomId1}/close`, { method: "POST", token: admin });
check("admin force-close of quick room", close1.status === 200);
const afterClose = await Promise.all(four.map((t) => queueStatus(t)));
check("all matched pointers cleared after close", afterClose.every((s) => !s.roomId && s.inQueue === false));

// --- test 2: fresh queue entrant is not "still matched" ---------------------
console.log("test 2: fresh queue entrant not still matched");
const rejoin = await api("/quick-match/join", { method: "POST", token: four[0] });
const rejoinStatus = rejoin.data;
check("rejoin succeeds after room closed", rejoin.status === 200 && rejoinStatus.inQueue === true);
check("fresh entrant has no stale matched pointer", rejoinStatus.roomId === null);
await api("/quick-match/leave", { method: "POST", token: four[0] });
check("leave queue clears the slot", (await queueStatus(four[0])).inQueue === false);

// --- test 3: seating at a room evicts the queue slot ------------------------
console.log("test 3: seating at a table evicts the queue slot");
const queued = await loginGuest("میهمان صف و میز");
await api("/quick-match/join", { method: "POST", token: queued });
check("player queued", (await queueStatus(queued)).inQueue === true);
const host = await loginGuest("میزبان دوستانه");
const room = await api("/rooms", { method: "POST", token: host, body: { name: "میز صف تخلیه", mode: "کلاسیک ۲ در برابر ۲", stake: 0 } });
const friendRoomId = room.data.id ?? room.data.room?.id;
await api(`/rooms/${friendRoomId}/join`, { method: "POST", token: queued });
const evicted = await queueStatus(queued);
check("seated player's queue slot evicted", evicted.inQueue === false);

// the eviction must persist: a full batch of OTHER players must not pull
// the seated player into an auto-matched quick table
const batch = [];
for (let i = 0; i < 4; i += 1) batch.push(await loginGuest(`دور دوم صف ${i + 1}`));
for (const token of batch) await api("/quick-match/join", { method: "POST", token });
const roomId2 = (await queueStatus(batch[0])).roomId;
check("full batch auto-matches into its own room", !!roomId2);
const stillSeated = await queueStatus(queued);
check("seated player NOT pulled into the new quick table", stillSeated.roomId === null && stillSeated.inQueue === false);
const close2 = await api(`/admin/rooms/${roomId2}/close`, { method: "POST", token: admin });
check("second quick room closed", close2.status === 200);

// --- test 4: play-with-bots offer flow unaffected ---------------------------
console.log("test 4: play-with-bots flow unaffected");
const botPlayer = await loginGuest("بازیکن ربات‌ها");
await api("/quick-match/join", { method: "POST", token: botPlayer });
const tooEarly = await api("/quick-match/play-bots", { method: "POST", token: botPlayer });
check("bot offer rejected before the 5s window", tooEarly.status === 409);
await sleep(5200);
const botGame = await api("/quick-match/play-bots", { method: "POST", token: botPlayer });
check("bot game starts after the window", botGame.status === 200 && !!botGame.data?.roomId);
const roomId3 = botGame.data?.roomId;
check("bot player matched pointer set", (await queueStatus(botPlayer)).roomId === roomId3);
const close3 = await api(`/admin/rooms/${roomId3}/close`, { method: "POST", token: admin });
check("bot room closed", close3.status === 200);
check("bot player pointer cleared after close", (await queueStatus(botPlayer)).roomId === null);

await killServer();
console.log(failed === 0 ? "\nQUICKMATCH LEAK TESTS: ALL PASSED ✅" : `\nQUICKMATCH LEAK TESTS: ${failed} FAILED ❌`);
process.exit(failed === 0 ? 0 : 1);
