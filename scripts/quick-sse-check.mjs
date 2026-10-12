/**
 * REM-006 fast check — the SSE-hardening verification as a ~15s standalone
 * run (vs ~4min for the full smoke). Expects a live server (run via
 * `bash scripts/run-quick.sh`, which boots one on :8090 with the same
 * calibration: RATE_LIMIT_SSE_CONNECT_MAX=20).
 *
 * Covers, in order:
 *   1. TEST-005 canary  — ?access_token= never appears in the server log
 *      (probes: plain access log, SSE surface, malformed-JSON 500 path).
 *   2. TEST-006 burst   — 25 SSE connect attempts from one fresh player:
 *      each mints a ticket; mint+connect share the sse.connect budget
 *      (max 20), so 10 accepted, 11th+ 429.
 *   3. REL-003          — normal endpoints still 200 while SSE-capped.
 *   4. retry prologue   — first bytes of every stream are `retry: 5000`
 *      and the lobby snapshot still follows.
 *
 * Usage: HOKM_API=http://localhost:8090 SMOKE_SERVER_LOG=/tmp/... node scripts/quick-sse-check.mjs
 * Exit 0 = all checks passed.
 */
import { existsSync, readFileSync } from "node:fs";

const API = process.env.HOKM_API ?? "http://localhost:8080";
const LOG_FILE = process.env.SMOKE_SERVER_LOG;

let failures = 0;
const ok = (label) => console.log(`  ✓ ${label}`);
const fail = (label, detail) => {
  failures += 1;
  console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- 1. canary: the token must never reach a log line ------------------------
async function canaryCheck() {
  if (!LOG_FILE || !existsSync(LOG_FILE)) {
    fail("canary: SMOKE_SERVER_LOG not set/readable", LOG_FILE ?? "(unset)");
    return;
  }
  const canary = `secret-canary-quick-${Date.now()}`;
  await fetch(`${API}/api/health/stats?access_token=${canary}`); // pino-http access log
  const noFallback = await fetch(`${API}/api/lobby/events?access_token=${canary}`); // #7: fallback must be gone
  if (noFallback.status !== 401) fail("query access_token fallback must be gone (#7)", `lobby/events gave ${noFallback.status}`);
  const bad = await fetch(`${API}/api/auth/guest?access_token=${canary}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{not-json", // express.json SyntaxError → global error handler
  });
  if (bad.status < 400) fail("canary: malformed-JSON probe must 4xx/5xx", `got ${bad.status}`);
  let logText = "";
  let sawErrorLog = false;
  for (let i = 0; i < 12 && !sawErrorLog; i += 1) {
    await sleep(250);
    logText = readFileSync(LOG_FILE, "utf8");
    sawErrorLog = logText.includes("Unhandled request error");
  }
  if (!sawErrorLog) fail("canary: error log never observed", "no 'Unhandled request error' within 3s");
  else if (logText.includes(canary)) fail("canary: access_token leaked into logs");
  else ok("canary: access_token absent from every log line (access log, SSE, error handler)");
  // #7: a minted ticket must not be logged either.
  const login = await fetch(`${API}/api/auth/guest`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ displayName: `قناری${Math.floor(Math.random() * 100000)}` }),
  });
  const { token: guestToken } = await login.json();
  const mint = await fetch(`${API}/api/sse/ticket`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${guestToken}` } });
  if (mint.status !== 200) fail("ticket mint failed", `status ${mint.status}`);
  else {
    const { ticket } = await mint.json();
    const probe = await fetch(`${API}/api/lobby/events?ticket=${encodeURIComponent(ticket)}`, { headers: { accept: "text/event-stream" } });
    if (probe.status !== 200) fail("minted ticket must open the SSE stream", `events status ${probe.status}`);
    probe.body?.cancel();
    await sleep(500);
    if (readFileSync(LOG_FILE, "utf8").includes(ticket)) fail("canary: ticket value leaked into logs");
    else ok("canary: minted ticket absent from every log line");
    // single-use: replaying the consumed ticket must 401
    const replay = await fetch(`${API}/api/lobby/events?ticket=${encodeURIComponent(ticket)}`, { headers: { accept: "text/event-stream" } });
    if (replay.status === 401) ok("ticket is single-use — replay rejected with 401");
    else fail("ticket replay must 401", `got ${replay.status}`);
  }
}

// --- 2+3+4. burst, global-budget integrity, prologue -------------------------
async function burstCheck() {
  const login = await fetch(`${API}/api/auth/guest`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ displayName: `پارسا${Math.floor(Math.random() * 100000)}` }),
  });
  const { token } = await login.json();
  if (!token) {
    fail("burst: guest login failed", `status ${login.status}`);
    return;
  }
  const controllers = [];
  let firstStream = null;
  const statuses = [];
  // #7: each SSE connect first mints a single-use ticket; mint + connect
  // share the sse.connect budget (max 20), so 25 attempts split 10/15.
  for (let i = 0; i < 25; i += 1) {
    const controller = new AbortController();
    controllers.push(controller);
    try {
      const mint = await fetch(`${API}/api/sse/ticket`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      });
      if (mint.status !== 200) { statuses.push(mint.status); continue; }
      const { ticket } = await mint.json();
      const res = await fetch(`${API}/api/lobby/events?ticket=${encodeURIComponent(ticket)}`, {
        signal: controller.signal,
        headers: { accept: "text/event-stream" },
      });
      statuses.push(res.status);
      if (i === 0) firstStream = res;
    } catch {
      statuses.push(0);
    }
  }
  const accepted = statuses.filter((code) => code === 200).length;
  const throttled = statuses.filter((code) => code === 429).length;
  if (accepted === 10 && throttled === 15) ok("burst (#7): 10 ticket+connects accepted, 11th+ 429 (shared budget)");
  else fail("burst: wrong split", `accepted=${accepted} throttled=${throttled}`);

  const stillFine = await fetch(`${API}/api/profile/me`, { headers: { authorization: `Bearer ${token}` } });
  if (stillFine.status === 200) ok("global budget unharmed: /profile/me 200 while SSE-capped");
  else fail("storm leaked into the global budget", `/profile/me → ${stillFine.status}`);

  if (firstStream?.status === 200) {
    const { value } = await firstStream.body.getReader().read();
    const firstChunk = Buffer.from(value).toString("utf8");
    if (firstChunk.startsWith("retry: 5000")) ok("retry: 5000 prologue is the first stream bytes");
    else fail("retry prologue missing", JSON.stringify(firstChunk.slice(0, 80)));
    if (/event: rooms-state/.test(firstChunk)) ok("lobby snapshot still delivered after the prologue");
    else fail("snapshot missing after prologue", JSON.stringify(firstChunk.slice(0, 120)));
  } else {
    fail("could not inspect an accepted SSE stream", `first status ${firstStream?.status}`);
  }
  for (const controller of controllers) controller.abort();
}

console.log(`quick-sse-check against ${API}`);
await canaryCheck();
await burstCheck();
console.log(failures === 0 ? "QUICK SSE CHECK: ALL PASSED ✅" : `QUICK SSE CHECK: ${failures} FAILED ❌`);
process.exit(failures === 0 ? 0 : 1);
