/**
 * OPT-3 — API hygiene test (standalone, owns its server).
 *
 * 1. RANKINGS SHAPE (API-001): GET /rankings returns { board, me }.
 *    - empty ladder → { board: [], me: null }
 *    - board non-empty, caller unranked → me is a synthetic profile row
 *      (rank = board.length + 1), NOT appended to the board
 *    - caller inside the board → me mirrors the caller's board row
 *      (server 2 reboots after a SQL wins update; the session token
 *      survives because SESSION_SECRET is fixed in this test env).
 * 2. OTP LOGGING (API-004): both OTP send routes emit exactly one
 *    structured log per request with an `outcome` field
 *    (not_linked | not_configured); the raw phone and the OTP code never
 *    appear in the route's own log lines (phone is masked).
 * 3. PARAM SCHEMAS (API-002/003): the bot-fill vote and bid routes parse
 *    their dedicated params schemas and still 404 cleanly on unknown ids.
 *    Full behavior preservation (auction flow, vote flow) is covered by
 *    the full smoke suite, which also runs against this build.
 *
 * Requires a FRESH migrated DB — the script drops + recreates + migrates
 * automatically (like run-smoke.sh --fresh-db). Postgres must be up
 * (pg_ctlcluster 15 main start if the sandbox dropped it).
 *
 * Run: node scripts/test-opt3-api-hygiene.mjs
 */
import { spawn, execSync } from "node:child_process";
import fs from "node:fs";

const API = "http://localhost:8090";
// GOTCHA: never inherit the platform DATABASE_URL (host "base") — the server
// would silently boot in-memory. Local Postgres is the only valid target.
const DB_URL = process.env.HOKM_TEST_DATABASE_URL ?? "postgres://hokm:hokm@localhost:5432/hokm";
const STAMP = Date.now();
const ACE_ID = `ladder-ace-${STAMP}`;
const ACE_NAME = `Ladder Ace ${STAMP}`;
const PHONE = "09121234567"; // normalized → +989121234567
const PHONE_E164 = "+989121234567";
const MASKED_PHONE = "+98912 *** 4567";
const SESSION_SECRET = "opt3-test-secret-16chars-min";
const SERVER_ENV = {
  ...process.env,
  DATABASE_URL: DB_URL,
  PORT: "8090",
  RATE_LIMIT_PROFILE: "test",
  TELEGRAM_BOT_MODE: "off",
  SESSION_SECRET,
  // KAVENEGAR_API_KEY deliberately unset → sendOtpSms → not_configured.
  KAVENEGAR_API_KEY: "",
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
        const logText = fs.readFileSync(logPath, "utf8");
        if (logText.includes("FATAL: database is unreachable")) {
          throw new Error("server booted IN-MEMORY (database unreachable) — start postgres");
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
  await sleep(600);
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

const sql = (statement) =>
  execSync(`PGPASSWORD=hokm psql -U hokm -h localhost hokm -v ON_ERROR_STOP=1 -t -A -c ${JSON.stringify(statement)}`, { stdio: "pipe" }).toString().trim();

// --- pino-pretty gotcha (REM-010): dev logs are multi-line with ANSI codes
// between the field name and the colon. Assert fields with ANSI-tolerant
// regex windows, never per-line JSON parsing.
const stripAnsi = (text) => text.replace(/\u001b\[\d+m/g, "");
const countLogs = (logText, message) => {
  const plain = stripAnsi(logText);
  return [...plain.matchAll(new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))].length;
};
// Every line-block whose message line is "OTP send": pino-pretty prints the
// message first, fields on the following indented lines — so split the log
// on the message marker and inspect each following chunk (~300 chars).
const otpSendChunks = (logText) =>
  stripAnsi(logText)
    .split("OTP send")
    .slice(1)
    .map((chunk) => chunk.slice(0, 300));
const chunkField = (chunk, name) => {
  const m = new RegExp(`${name}:\\s*"?([^"\\s,}]+)"?`).exec(chunk);
  return m ? m[1] : null;
};

console.log("OPT-3 API hygiene test\n");

// --- stage 0: fresh DB + migrate -----------------------------------------
console.log("stage 0: fresh DB + migrate");
try {
  execSync("pg_isready -h localhost -p 5432", { stdio: "pipe" });
} catch {
  execSync("pg_ctlcluster 15 main start", { stdio: "pipe" });
  await sleep(1500);
}
execSync(`PGPASSWORD=hokm dropdb -U hokm -h localhost --if-exists hokm`, { stdio: "pipe" });
execSync(`PGPASSWORD=hokm createdb -U hokm -h localhost hokm`, { stdio: "pipe" });
execSync(`DATABASE_URL=${DB_URL} pnpm --filter ./artifacts/api-server run migrate`, { stdio: "pipe" });

// Pre-boot seed: a ranked player so the all-time board is non-empty.
sql(`INSERT INTO player_profiles (id, display_name, handle, level_title, rating, wins) VALUES ('${ACE_ID}', '${ACE_NAME}', 'ladder_ace_${STAMP}', 'استاد', 1200, 5)`);

// --- stage 1: rankings shape (unranked caller + empty period board) ------
await bootServer("/tmp/opt3-server1.log");
console.log("stage 1: server 1 up — rankings shape");

const guest = await api("/auth/guest", { method: "POST", body: { displayName: "Opt3 Guest" } });
if (guest.status !== 200) throw new Error(`guest login failed: ${guest.status}`);
const token = guest.data.token;
const profile = await api("/profile/me", { token });
const myId = profile.data.id ?? profile.data.player?.id;
check("guest minted + profile readable", Boolean(myId));

// 1a. board non-empty, caller unranked → me is synthetic, board stays clean.
const allRes = await api("/rankings", { token });
check("GET /rankings 200", allRes.status === 200);
const all = allRes.data ?? {};
check("response has board + me fields", Array.isArray(all.board) && "me" in all);
check("board holds the seeded ace only (no synthetic me appended)", all.board?.length === 1 && all.board[0]?.playerId === ACE_ID && all.board[0]?.player === ACE_NAME);
check("board row well-formed (ranking entry fields)", (() => {
  const b = all.board?.[0] ?? {};
  return b.rank === 1 && typeof b.player === "string" && typeof b.title === "string" && b.rating === 1200 && b.wins === 5 && typeof b.trend === "string";
})());
const meSynthetic = all.me ?? {};
check("me is my synthetic row (unranked): rank = board.length + 1, profile stats", meSynthetic.playerId === myId && meSynthetic.rank === 2 && meSynthetic.wins === 0 && meSynthetic.rating === 1000 && meSynthetic.player === "Opt3 Guest");

// 1b. empty ladder → { board: [], me: null }.
const dailyRes = await api("/rankings?period=daily", { token });
const daily = dailyRes.data ?? {};
check("empty ladder → board: []", dailyRes.status === 200 && Array.isArray(daily.board) && daily.board.length === 0);
check("empty ladder → me: null", daily.me === null);

// --- stage 2: param schema routes (API-002/003) --------------------------
console.log("stage 2: dedicated param schemas");
const botFillRes = await api("/rooms/no-such-room-x/bot-fill/vote", { method: "POST", token, body: { approve: true } });
check("bot-fill vote parses VoteRoomBotFillParams, 404 unknown room", botFillRes.status === 404);
const bidRes = await api("/tables/no-such-table-x/bid", { method: "POST", token, body: { amount: 9 } });
check("bid parses PlaceBidParams, 404 unknown table", bidRes.status === 404);

// --- stage 3: OTP logging (API-004) ---------------------------------------
console.log("stage 3: OTP send logging");
await sleep(400); // let earlier request logs flush
const logBefore = fs.readFileSync("/tmp/opt3-server1.log", "utf8");
const sendsBefore = countLogs(logBefore, "OTP send");

// 3a. recovery route, unknown phone → outcome not_linked, response unchanged.
const recUnknown = await api("/auth/phone/request-otp", { method: "POST", body: { phone: PHONE } });
check("recovery OTP (unknown phone) → 200 ok (anti-enumeration)", recUnknown.status === 200 && recUnknown.data?.ok === true && recUnknown.data?.expiresInSec === 300 && recUnknown.data?.token === undefined);
await sleep(800);
let log = fs.readFileSync("/tmp/opt3-server1.log", "utf8");
let chunks = otpSendChunks(log);
check("recovery unknown phone → exactly one OTP log", chunks.length === sendsBefore + 1);
{
  const c = chunks.at(-1) ?? "";
  check("recovery unknown phone → outcome: not_linked", chunkField(c, "outcome") === "not_linked");
  check("recovery unknown phone → purpose: phone_recovery", chunkField(c, "purpose") === "phone_recovery");
  check("recovery log has masked phone, never the raw number", c.includes(MASKED_PHONE) && !c.includes(PHONE_E164));
}

// 3b. link route, unlinked phone → 503 not_configured + one log.
const linkRes = await api("/account/phone/request-otp", { method: "POST", token, body: { phone: PHONE } });
check("link OTP → 503 (no SMS provider in test env)", linkRes.status === 503);
await sleep(800);
log = fs.readFileSync("/tmp/opt3-server1.log", "utf8");
chunks = otpSendChunks(log);
check("link OTP → exactly one OTP log", chunks.length === sendsBefore + 2);
{
  const c = chunks.at(-1) ?? "";
  check("link OTP → outcome: not_configured", chunkField(c, "outcome") === "not_configured");
  check("link OTP → purpose: phone_link", chunkField(c, "purpose") === "phone_link");
  check("link OTP log masked only", c.includes(MASKED_PHONE) && !c.includes(PHONE_E164));
}

// 3c. link the phone (operator flow: code is logged server-side when no
// provider is configured), then recovery with a LINKED phone → not_configured.
const codeMarker = `code for ${PHONE_E164}: `;
const codeMatch = (() => {
  const plain = stripAnsi(log);
  const at = plain.lastIndexOf(codeMarker);
  if (at < 0) return null;
  const code = plain.slice(at + codeMarker.length, at + codeMarker.length + 6);
  return /^\d{6}$/.test(code) ? [code] : null;
})();
check("OTP code recoverable from provider-down log (pre-existing operator affordance)", Boolean(codeMatch));
if (codeMatch) {
  const verify = await api("/account/phone/verify", { method: "POST", token, body: { phone: PHONE, code: codeMatch[0] } });
  check("phone linked via verify", verify.status === 200);
  const recLinked = await api("/auth/phone/request-otp", { method: "POST", body: { phone: PHONE } });
  check("recovery OTP (linked phone) → 200 ok (shape unchanged)", recLinked.status === 200 && recLinked.data?.ok === true);
  await sleep(800);
  log = fs.readFileSync("/tmp/opt3-server1.log", "utf8");
  chunks = otpSendChunks(log);
  check("recovery linked phone → exactly one OTP log", chunks.length === sendsBefore + 3);
  const c = chunks.at(-1) ?? "";
  check("recovery linked phone → outcome: not_configured", chunkField(c, "outcome") === "not_configured");
  check("no OTP code in any route OTP log", otpSendChunks(log).every((chunk) => !chunk.includes(codeMatch[0])));
  check("raw phone never in route OTP logs", otpSendChunks(log).every((chunk) => !chunk.includes(PHONE_E164)));
}

await killServer();

// --- stage 4: caller inside the board → me mirrors the board row ---------
console.log("stage 4: reboot — caller ranked, me mirrors board row");
sql(`UPDATE player_profiles SET wins = 3, rating = 1100 WHERE id = '${myId}'`);
await bootServer("/tmp/opt3-server2.log");
const rankedRes = await api("/rankings", { token }); // same token: SESSION_SECRET fixed
check("session token survives reboot (fixed SESSION_SECRET)", rankedRes.status === 200);
const ranked = rankedRes.data ?? {};
check("board now ranks ace + me (2 rows, dense ranks)", (() => {
  const b = ranked.board ?? [];
  return b.length === 2 && b[0]?.rank === 1 && b[0]?.playerId === ACE_ID && b[1]?.rank === 2 && b[1]?.playerId === myId;
})());
const meRanked = ranked.me ?? {};
const myBoardRow = (ranked.board ?? []).find((row) => row.playerId === myId) ?? {};
check("me mirrors my board row (rank, wins, rating, playerId)", meRanked.rank === myBoardRow.rank && meRanked.wins === myBoardRow.wins && meRanked.rating === myBoardRow.rating && meRanked.playerId === myId && meRanked.playerId === myId);
check("me is NOT a duplicate row appended after the board", (ranked.board ?? []).every((row) => row.rank <= (ranked.board ?? []).length));

await killServer();

console.log(`\n${failed === 0 ? "ALL CHECKS PASS" : `${failed} CHECK(S) FAILED`}`);
process.exit(failed === 0 ? 0 : 1);
