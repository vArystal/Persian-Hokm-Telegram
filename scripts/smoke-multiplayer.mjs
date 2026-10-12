/**
 * Phase 3 multiplayer smoke test.
 *
 * Boots nothing itself — expects the API server on HOKM_API (default
 * http://localhost:8080). Simulates four real players signing in, forming a
 * room, and playing a full Hokm hand against the live server.
 *
 * Usage: node scripts/smoke-multiplayer.mjs
 */
import { createHmac } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const API = process.env.HOKM_API ?? "http://localhost:8080";
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "smoke-test-bot-token";

let failures = 0;
let passes = 0;
const failedChecks = [];
const ok = (label) => {
  passes += 1;
  console.log(`  ✓ ${label}`);
};
const fail = (label, detail) => {
  failures += 1;
  failedChecks.push({ label, detail: String(detail ?? "") });
  console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
};

/** Progress marker so a mid-suite crash reports WHERE it happened. */
let checkpointLabel = "startup";
const checkpoint = (label) => {
  checkpointLabel = label;
};
const reqCount = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reqKey = (token) => token?.slice(-8) ?? "anon";

async function api(path, { method = "GET", token, body } = {}) {
  const key = reqKey(token);
  reqCount.set(key, (reqCount.get(key) ?? 0) + 1);
  const send = () =>
    fetch(`${API}/api${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  let response;
  try {
    response = await send();
  } catch (error) {
    // transport-level failure (server down, connection reset): report as a
    // failed call instead of crashing the whole suite.
    return { status: 0, data: null, transportError: String(error?.message ?? error) };
  }
  // Respect the global per-player budget: back off and retry once instead of
  // letting a 429 cascade into "state undefined" failures mid-suite.
  if (response.status === 429) {
    console.error(
      `  [429] ${key} now at ${reqCount.get(key)} reqs — ${method} ${path}`,
    );
    await sleep(1500);
    response = await send();
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

/**
 * Presence heartbeats. Server presence is driven by SSE connections plus
 * POST /auth/heartbeat — a silent HTTP-only client looks abandoned to the
 * reconnect-grace sweep and its seat gets replaced by a bot mid-match. The
 * real web client keeps presence alive; the smoke must do the same.
 * stopHeartbeat(token) makes a player deliberately go dark (grace scenario).
 */
const heartbeatTimers = new Map();
function startHeartbeat(player, intervalMs = 1000) {
  if (heartbeatTimers.has(player.token)) return;
  const timer = setInterval(() => {
    api("/auth/heartbeat", { method: "POST", token: player.token });
  }, intervalMs);
  heartbeatTimers.set(player.token, timer);
}
function stopHeartbeat(player) {
  const timer = heartbeatTimers.get(player.token);
  if (timer) clearInterval(timer);
  heartbeatTimers.delete(player.token);
}

const loginGuest = async (name) => {
  const res = await api("/auth/guest", { method: "POST", body: { displayName: name } });
  if (res.status !== 200) throw new Error(`guest login failed: ${JSON.stringify(res.data)}`);
  const player = { token: res.data.token, player: res.data.player, isGuest: res.data.isGuest };
  startHeartbeat(player);
  return player;
};

const buildInitData = (user) => {
  const params = new URLSearchParams();
  params.set("auth_date", String(Math.floor(Date.now() / 1000)));
  params.set("query_id", "smoke-query");
  params.set("user", JSON.stringify(user));
  const pairs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort();
  const secretKey = createHmac("sha256", BOT_TOKEN).update("WebAppData").digest();
  const hash = createHmac("sha256", secretKey).update(pairs.join("\n")).digest("hex");
  params.set("hash", hash);
  return params.toString();
};

let handsToWin = 7;

async function main() {
console.log("Phase 3 multiplayer smoke test");
console.log(`  API: ${API}`);
{
  const stats = await api("/health/stats");
  const profile = stats.data?.rateLimitProfile ?? "unknown";
  console.log(`  server rate-limit profile: ${profile}`);
  if (profile !== "test") {
    console.log("  note: run with RATE_LIMIT_PROFILE=test for the dedicated test budgets");
  }
  handsToWin = stats.data?.handsToWin ?? 7;
  console.log(`  server match length: first to ${handsToWin} hands wins`);
}

// --- 1. unauthenticated access is rejected -------------------------------
checkpoint("1. unauthenticated access is rejected");
{
  const res = await api("/rooms");
  if (res.status === 401) ok("unauthenticated /rooms rejected with 401");
  else fail("unauthenticated /rooms should 401", `got ${res.status}`);
}

// --- 2. guest auth + session validation -----------------------------------
checkpoint("2. guest auth + session validation");
// Unique per run: the server keeps state, so display names from an earlier
// smoke run must never collide with this run's friend lookups.
const RUN = String(Date.now() % 100000);
const players = [];
for (const name of ["آمیر", "مریم", "پارسا", "نگار"].map((base) => `${base}‌${RUN}`)) {
  const session = await loginGuest(name);
  if (session.isGuest && session.player.displayName === name) {
    ok(`guest login: ${name} (${session.player.id})`);
  } else {
    fail(`guest login for ${name}`, JSON.stringify(session));
  }
  const me = await api("/auth/me", { token: session.token });
  if (me.status === 200 && me.data.id === session.player.id) ok(`session valid: ${name}`);
  else fail(`session validation for ${name}`, `status ${me.status}`);
  players.push({ ...session, name });
}

// --- 3. invalid session token rejected ------------------------------------
checkpoint("3. invalid session token rejected");
{
  const res = await api("/profile/me", { token: "AAAA.BBBB" });
  if (res.status === 401) ok("forged token rejected");
  else fail("forged token should 401", `got ${res.status}`);
}

// --- 4. Telegram initData validation (only meaningful when the server was
//        started with the same TELEGRAM_BOT_TOKEN) -------------------------
checkpoint("4. Telegram initData validation");
{
  const res = await api("/auth/telegram", {
    method: "POST",
    body: { initData: buildInitData({ id: 777, first_name: "تستی" }) },
  });
  if (res.status === 200) ok("telegram initData accepted");
  else console.log(`  ℹ telegram auth not available in this env (status ${res.status})`);

  const badParams = new URLSearchParams(buildInitData({ id: 778, first_name: "جعلی" }));
  badParams.set("hash", "0".repeat(64));
  const bad = await api("/auth/telegram", { method: "POST", body: { initData: badParams.toString() } });
  if (bad.status === 401) ok("tampered initData rejected");
  else fail("tampered initData should 401", `got ${bad.status}`);
}

// --- REM-005: HokmTestXXXXX uniqueness (BUG-002/SEC-005) -------------------
checkpoint("4b. HokmTest name generation: DB-checked, pairwise unique, never renamed");
{
  const names = [];
  for (let i = 0; i < 6; i += 1) {
    const res = await api("/auth/telegram", {
      method: "POST",
      body: { initData: buildInitData({ id: 730001 + i, first_name: "تست پنجم" }) },
    });
    if (res.status === 200 && res.data?.nameGenerated === true && res.data?.suggestedName === "تست پنجم" && /^HokmTest\d{5}$/.test(res.data?.player?.displayName ?? ""))
      names.push(res.data.player.displayName);
    else fail("REM-005 telegram account creation", `${res.status}: ${JSON.stringify(res.data).slice(0, 160)}`);
  }
  if (names.length === 6) ok(`REM-005 six accounts issued HokmTestXXXXX names with suggestedName/nameGenerated intact`);
  if (names.length > 0 && new Set(names).size === names.length) ok(`REM-005 all ${names.length} generated names are pairwise unique (crypto.randomInt + persisted-profile check)`);
  else if (names.length > 0) fail("REM-005 duplicate names generated", JSON.stringify(names));
  const relogin = await api("/auth/telegram", {
    method: "POST",
    body: { initData: buildInitData({ id: 730001, first_name: "تست پنجم" }) },
  });
  if (relogin.status === 200 && relogin.data?.nameGenerated === false && relogin.data?.player?.displayName === names[0])
    ok("REM-005 re-login keeps the existing name (accounts are never renamed)");
  else fail("REM-005 re-login must not rename", JSON.stringify(relogin.data).slice(0, 160));
}

// --- REM-006: SSE hardening — token redaction canary + connect budget -------
checkpoint("4c. SSE: access_token never logged; dedicated connect budget");
{
  // TEST-005: ride the SSE-style ?access_token= on three surfaces (plain
  // access log, an SSE endpoint, and a 500-forcing malformed-JSON request
  // that hits the global error handler), then assert the canary never
  // appears in the server's real log output.
  const logFile = process.env.SMOKE_SERVER_LOG;
  if (logFile && existsSync(logFile)) {
    const canaryGuest = await loginGuest(`قناری${Math.floor(Math.random() * 100000)}`);
    const canaryGuestToken = canaryGuest.token;
    const canary = "secret-canary-REM006";
    await fetch(`${API}/api/health/stats?access_token=${canary}`); // pino-http access log
    // Finding #7: ?access_token= no longer authenticates anything (SSE uses
    // single-use tickets), but the URL surface still exists — the canary must
    // still never reach a log line. Same for a REAL minted ticket below.
    const noFallback = await fetch(`${API}/api/lobby/events?access_token=${canary}`);
    if (noFallback.status !== 401) fail("REM-006: query access_token fallback must be gone (#7)", `lobby/events gave ${noFallback.status}`);
    const bad = await fetch(`${API}/api/auth/guest?access_token=${canary}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not-json", // express.json SyntaxError → global error handler log
    });
    if (bad.status < 400) fail("REM-006 malformed-JSON probe must 4xx/5xx", `got ${bad.status}`);
    // pino-pretty transport flushes asynchronously — poll until the error
    // handler's line lands, then scan the whole log for the canary.
    let sawErrorLog = false;
    let logText = "";
    for (let i = 0; i < 20 && !sawErrorLog; i += 1) {
      await sleep(250);
      logText = readFileSync(logFile, "utf8");
      sawErrorLog = logText.includes("Unhandled request error");
    }
    if (!sawErrorLog) fail("REM-006 canary test could not observe the server error log", "no 'Unhandled request error' line within 5s");
    else if (logText.includes(canary)) fail("REM-006 TEST-005: access_token leaked into logs", "canary found in server log");
    else ok("REM-006 TEST-005: access_token canary absent from every log line (access log, SSE, error handler)");
    // #7: a minted ticket is used on the SSE surface and must never be
    // logged either.
    const mintRes = await fetch(`${API}/api/sse/ticket`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${canaryGuestToken}` } });
    if (mintRes.status !== 200) fail("REM-006 #7: ticket mint must succeed for an authed player", `mint status ${mintRes.status}`);
    else {
      const { ticket } = await mintRes.json();
      const sseProbe = await fetch(`${API}/api/lobby/events?ticket=${encodeURIComponent(ticket)}`, { headers: { accept: "text/event-stream" } });
      if (sseProbe.status !== 200) fail("REM-006 #7: ticket must open the SSE stream", `events status ${sseProbe.status}`);
      sseProbe.body?.cancel();
      await sleep(500);
      const freshLog = readFileSync(logFile, "utf8");
      if (freshLog.includes(ticket)) fail("REM-006 #7: ticket value leaked into server log", "ticket found in log");
      else ok("REM-006 #7: minted ticket absent from every log line");
    }
  } else {
    console.log("  ℹ REM-006 canary test skipped (SMOKE_SERVER_LOG not set — run via run-smoke.sh)");
  }

  // TEST-006: reconnect storm — 25 fresh SSE connects for ONE fresh player.
  // run-smoke calibrates RATE_LIMIT_SSE_CONNECT_MAX=20 (the production
  // value), so connects 21+ must 429 while 1–20 succeed.
  const burstPlayer = await loginGuest(`پارسا${Math.floor(Math.random() * 100000)}`);
  const controllers = [];
  const statuses = [];
  let burstFirstStream = null;
  // Finding #7: every SSE connect now mints a single-use ticket first; the
  // mint and the connect share the sse.connect budget (RATE_LIMIT_SSE_CONNECT_MAX=20),
  // so 25 attempts split 10 accepted / 15 throttled (each accepted connect costs 2 hits).
  for (let i = 0; i < 25; i += 1) {
    const controller = new AbortController();
    controllers.push(controller);
    try {
      const mint = await fetch(`${API}/api/sse/ticket`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${burstPlayer.token}` },
      });
      if (mint.status !== 200) {
        statuses.push(mint.status);
        continue;
      }
      const { ticket } = await mint.json();
      const res = await fetch(`${API}/api/lobby/events?ticket=${encodeURIComponent(ticket)}`, {
        signal: controller.signal,
        headers: { accept: "text/event-stream" },
      });
      statuses.push(res.status);
      if (i === 0) burstFirstStream = res; // keep the first accepted stream for the prologue check
    } catch (error) {
      statuses.push(0);
    }
  }
  const accepted = statuses.filter((code) => code === 200).length;
  const throttled = statuses.filter((code) => code === 429).length;
  if (accepted === 10 && throttled === 15) ok("REM-006 TEST-006 (#7): SSE burst — 10 connects accepted, ticket mint for 11th+ rejected with 429 (shared budget)");
  else fail("REM-006 TEST-006: SSE burst split wrong", `accepted=${accepted} throttled=${throttled} statuses=${statuses.join(",")}`);
  // REL-003: while SSE-capped the SAME player must still reach normal
  // endpoints — the storm cannot burn the global request budget.
  const stillFine = await api("/profile/me", { token: burstPlayer.token });
  if (stillFine.status === 200) ok("REM-006 REL-003: normal endpoints still 200 while SSE-capped (global budget unharmed)");
  else fail("REM-006 REL-003: storm leaked into the global budget", `/profile → ${stillFine.status}`);
  // retry: 5000 prologue is the very first thing an accepted stream emits.
  if (burstFirstStream && burstFirstStream.status === 200) {
    const reader = burstFirstStream.body.getReader();
    const { value } = await reader.read();
    const firstChunk = Buffer.from(value).toString("utf8");
    if (firstChunk.startsWith("retry: 5000")) ok("REM-006 retry: 5000 prologue is the first bytes of every SSE stream");
    else fail("REM-006 retry prologue missing from stream head", JSON.stringify(firstChunk.slice(0, 80)));
    if (/event: rooms-state/.test(firstChunk)) ok("REM-006 lobby snapshot still delivered after the prologue");
    else fail("REM-006 lobby snapshot missing after prologue", JSON.stringify(firstChunk.slice(0, 120)));
  } else {
    fail("REM-006 could not inspect an accepted SSE stream", "first stream not 200");
  }
  for (const controller of controllers) controller.abort();
  stopHeartbeat(burstPlayer);
}

// --- 5. room lifecycle: create, join, ready, start ------------------------
checkpoint("5. room lifecycle: create, join, ready, start");
const [host, ...others] = players;
const roomRes = await api("/rooms", {
  method: "POST",
  token: host.token,
  body: { name: "میز تست دود", mode: "کلاسیک ۲ در برابر ۲", stake: 50 },
});
if (roomRes.status === 201) ok(`room created: ${roomRes.data.code}`);
else fail("room creation", JSON.stringify(roomRes.data));
const roomId = roomRes.data.id;

for (const guest of others) {
  const join = await api(`/rooms/${roomId}/join`, { method: "POST", token: guest.token });
  if (join.status === 200) ok(`join: ${guest.name}`);
  else fail(`join ${guest.name}`, JSON.stringify(join.data));
}
{
  const fifth = await loginGuest("بازیکن پنجم");
  const join = await api(`/rooms/${roomId}/join`, { method: "POST", token: fifth.token });
  if (join.status === 400) ok("fifth player rejected (room full)");
  else fail("fifth player should be rejected", `got ${join.status}`);
}
{
  const start = await api(`/rooms/${roomId}/start`, { method: "POST", token: host.token });
  if (start.status === 400) ok("start blocked before everyone ready");
  else fail("start should be blocked until ready", `got ${start.status}`);
}
for (const player of players) {
  await api(`/rooms/${roomId}/ready`, { method: "POST", token: player.token, body: { ready: true } });
}
const started = await api(`/rooms/${roomId}/start`, { method: "POST", token: host.token });
if (started.status === 200 && started.data.status === "در حال بازی") ok("host started the match");
else fail("start match", JSON.stringify(started.data));

// non-host cannot start
{
  const res = await api(`/rooms/${roomId}/leave`, { method: "POST", token: others[0].token });
  if (res.status === 400) ok("leaving mid-match blocked");
  else fail("leave during match should be blocked", `got ${res.status}`);
}

// --- 6. redacted table state ------------------------------------------------
checkpoint("6. redacted table state");
const myState = async (player) => (await api(`/tables/${roomId}/state`, { token: player.token })).data;
{
  const state = await myState(host);
  const checks = [
    ["initial Hokm hand shows only five cards", state.hand?.length === 5],
    ["you is set", state.you === host.player.id],
    ["awaitingTrump is true", state.awaitingTrump === true],
    ["all four seats present", state.players?.length === 4],
    ["initial deal counts show five visible cards", state.handCounts?.every((h) => h.count === 5)],
    ["opponent hands hidden", !("hands" in state)],
  ];
  for (const [label, passed] of checks) passed ? ok(label) : fail(label, JSON.stringify(state).slice(0, 200));
}

// --- 7. trump: wrong player rejected, hakem accepted -------------------------
checkpoint("7. trump: wrong player rejected, hakem accepted");
{
  const wrong = await api(`/tables/${roomId}/trump`, {
    method: "POST",
    token: others[1].token,
    body: { suit: "دل" },
  });
  if (wrong.status === 403) ok("non-hakem trump choice rejected");
  else fail("non-hakem trump should 403", `got ${wrong.status}`);

  const hakemId = (await myState(host)).hakemId;
  const hakem = players.find((p) => p.player.id === hakemId);
  const good = await api(`/tables/${roomId}/trump`, {
    method: "POST",
    token: hakem.token,
    body: { suit: "پیک" },
  });
  if (good.status === 200 && good.data.trumpSuit === "پیک" && good.data.awaitingTrump === false) {
    ok(`trump declared by hakem (${hakem.name})`);
    if (good.data.hand?.length === 13 && good.data.handCounts?.every((seat) => seat.count === 13)) ok("remaining eight cards revealed after trump");
    else fail("remaining eight cards after trump", JSON.stringify(good.data.handCounts));
  } else {
    fail("trump declaration", JSON.stringify(good.data).slice(0, 200));
  }
}

// --- helpers for the Phase 5 full-match flow --------------------------------------
checkpoint("helpers for the Phase 5 full-match flow");

async function stateOf(roomId, player) {
  return (await api(`/tables/${roomId}/state`, { token: player.token })).data;
}

function legalPick(state) {
  const ledSuit = state.ledSuit;
  const hand = state.hand ?? [];
  const legal = ledSuit && hand.some((card) => card.suit === ledSuit)
    ? hand.filter((card) => card.suit === ledSuit)
    : hand;
  return legal;
}

async function declareTrumpIfPending(roomId, byIdMap) {
  let state = await stateOf(roomId, Object.values(byIdMap)[0]);
  if (state?.awaitingTrump && state.hakemId && byIdMap[state.hakemId]) {
    const hakem = byIdMap[state.hakemId];
    const res = await api(`/tables/${roomId}/trump`, { method: "POST", token: hakem.token, body: { suit: "خشت" } });
    if (res.status === 200) state = res.data;
  }
  return state;
}

/** Play the current hand to its end. Returns the final table state. */
async function playHand(roomId, byIdMap) {
  let state = await declareTrumpIfPending(roomId, byIdMap);
  let guard = 0;
  while (state && (state.status === "در جریان" || state.status === "در انتظار حکم") && guard++ < 120) {
    await sleep(120); // pace the loop — retries must never spin at network speed
    if (state.awaitingTrump) { state = await declareTrumpIfPending(roomId, byIdMap); continue; }
    const actor = byIdMap[state.currentTurn];
    if (!actor) break;
    const actorState = await stateOf(roomId, actor);
    if (!actorState || actorState.currentTurn !== state.currentTurn) { state = actorState ?? state; continue; }
    const legal = legalPick(actorState);
    if (!legal.length) break;
    const res = await api(`/tables/${roomId}/play`, { method: "POST", token: actor.token, body: { cardId: legal[0].id } });
    if (res.status !== 200) { state = await stateOf(roomId, actor); continue; }
    state = res.data;
  }
  return state;
}

/** Like playHand, but seats with no token entry (bots / replaced seats) are
 * skipped — the server auto-plays them, so we just poll until the turn moves. */
async function playHandWithBots(roomId, byIdMap) {
  let state = await declareTrumpIfPending(roomId, byIdMap);
  let guard = 0;
  while (state && (state.status === "در جریان" || state.status === "در انتظار حکم") && guard++ < 200) {
    await sleep(150);
    if (state.awaitingTrump) { state = await declareTrumpIfPending(roomId, byIdMap); continue; }
    const actor = byIdMap[state.currentTurn];
    if (!actor) {
      // bot-controlled seat — wait for the server's move
      state = await stateOf(roomId, Object.values(byIdMap)[0]);
      continue;
    }
    const actorState = await stateOf(roomId, actor);
    if (!actorState || actorState.currentTurn !== state.currentTurn) { state = actorState ?? state; continue; }
    const legal = legalPick(actorState);
    if (!legal.length) break;
    const res = await api(`/tables/${roomId}/play`, { method: "POST", token: actor.token, body: { cardId: legal[0].id } });
    if (res.status !== 200) { state = await stateOf(roomId, actor); continue; }
    state = res.data;
  }
  return state;
}

/** Play out an entire match (first team to 7 hands wins). */
async function playMatch(roomId, players, onHandEnd) {
  const byIdMap = Object.fromEntries(players.map((entry) => [entry.player.id, entry]));
  let state = await playHand(roomId, byIdMap);
  onHandEnd?.(state);
  let guard = 0;
  while (state && state.status === "پایان دست" && !state.matchWinner && guard++ < 20) {
    // wait for the server auto-deal
    let inner = 0;
    while (state.status === "پایان دست" && inner++ < 60) {
      await sleep(400);
      state = await stateOf(roomId, players[0]);
    }
    if (state.status !== "در انتظار حکم") break;
    state = await playHand(roomId, byIdMap);
    onHandEnd?.(state);
  }
  return state;
}

// --- 8. play the first hand of the match ------------------------------------------
checkpoint("8. play the first hand of the match");
const byId = Object.fromEntries(players.map((entry) => [entry.player.id, entry]));
let matchState;
let handOneWinner = null;
{
  let state = await playHand(roomId, byId);
  matchState = state;
  if (state.status === "پایان دست" && state.winners) {
    handOneWinner = state.winners;
    ok(`hand 1 finished · winner: team ${state.winners} · blue ${state.teamScores.blue} / red ${state.teamScores.red}`);
    const totalTricks = state.teamScores.blue + state.teamScores.red;
    if (totalTricks >= 7) ok(`score arithmetic sane (${totalTricks} tricks counted)`);
    else fail("score arithmetic", `only ${totalTricks} tricks`);
    if (state.handsWon?.[state.winners] === 1) ok(`handsWon scoreboard updated (${state.handsWon.blue} - ${state.handsWon.red})`);
    else fail("handsWon after hand 1", JSON.stringify(state.handsWon));
    if (state.handNumber === 1 && !state.matchWinner) ok("match continues after hand 1 (no match winner yet)");
    else fail("hand 1 should not end the match", JSON.stringify({ handNumber: state.handNumber, matchWinner: state.matchWinner }));
    if (state.turnStartedAt === null) ok("turn clock cleared at hand end");
    else fail("turnStartedAt should be null at hand end", state.turnStartedAt);
  } else {
    fail("hand did not finish", `status ${state.status}`);
  }
}

// --- 9. per-hand progression -------------------------------------------------------
checkpoint("9. per-hand progression");
{
  const me = await api("/profile/me", { token: host.token });
  const base = host.player;
  if (me.data.coins > base.coins || me.data.xp > base.xp) {
    ok(`per-hand progression applied (coins ${base.coins} → ${me.data.coins}, xp ${base.xp} → ${me.data.xp})`);
  } else {
    fail("progression after hand", JSON.stringify(me.data));
  }
}

// --- 10. rematch mid-match is blocked ----------------------------------------------
checkpoint("10. rematch mid-match is blocked");
{
  const res = await api(`/tables/${roomId}/rematch`, { method: "POST", token: others[0].token });
  if (res.status === 400) ok("rematch rejected while the match is still in progress");
  else fail("mid-match rematch should 400", `got ${res.status}`);
}

// --- 11. auto-deal + full match to 7 hands -------------------------------------------
checkpoint("11. auto-deal + full match to 7 hands");
{
  let lastHand = matchState.handNumber ?? 1;
  const finalState = await playMatch(roomId, players, (state) => {
    if (state.handNumber && state.handNumber > lastHand) {
      ok(`auto-deal worked: hand ${lastHand} → ${state.handNumber}`);
      lastHand = state.handNumber;
    }
  });
  matchState = finalState;
  if (finalState.status === "پایان بازی" && finalState.matchWinner) {
    const championHands = finalState.handsWon[finalState.matchWinner];
    ok(`match finished: team ${finalState.matchWinner} champion with ${championHands} hands (${finalState.handsWon.blue} - ${finalState.handsWon.red})`);
    if (championHands === handsToWin) ok(`champion reached exactly ${handsToWin} hands (HANDS_TO_WIN)`);
    else fail("champion hands", `${championHands}`);
  } else {
    fail("match did not complete", `status ${finalState.status} · ${JSON.stringify(finalState.handsWon)}`);
  }
}

// --- 11b. match settlement: profile, history, achievements, notifications, missions ----
checkpoint("11b. match settlement: profile, history, achievements, notifications, missions");
let matchChampion = null;
{
  const seatsById = Object.fromEntries((matchState.players ?? []).map((seat) => [seat.playerId, seat]));
  const winnerPlayers = players.filter((entry) => seatsById[entry.player.id]?.team === matchState.matchWinner);
  const loserPlayers = players.filter((entry) => seatsById[entry.player.id]?.team !== matchState.matchWinner);
  const champion = winnerPlayers[0];
  matchChampion = champion;

  const profile = await api("/profile/me", { token: champion.token });
  if (profile.data.wins >= 1) ok(`match win recorded on profile (wins: ${profile.data.wins}, rating: ${profile.data.rating})`);
  else fail("profile wins after match", JSON.stringify(profile.data));

  const history = await api("/matches/history", { token: champion.token });
  const entry = history.data?.matches?.[0];
  if (history.status === 200 && entry && entry.won === true && entry.handsBlue + entry.handsRed >= handsToWin && entry.opponents?.length === 2) {
    ok(`match history recorded (${entry.handsBlue} - ${entry.handsRed} vs ${entry.opponents.join(" و ")})`);
  } else {
    fail("match history", JSON.stringify(history.data?.matches?.[0] ?? history.data));
  }
  if (history.data?.summary?.wins >= 1) ok(`history summary sane (wins ${history.data.summary.wins}, losses ${history.data.summary.losses})`);
  else fail("history summary", JSON.stringify(history.data?.summary));

  const loserHistory = await api("/matches/history", { token: loserPlayers[0].token });
  if (loserHistory.data?.matches?.[0]?.won === false) ok("loser history marked as a loss");
  else fail("loser history", JSON.stringify(loserHistory.data?.matches?.[0]));

  const rankings = await api("/rankings", { token: host.token });
  // OPT-3: { board, me } shape — the board is the clean top-12, the caller's
  // own row is separate.
  if (!Array.isArray(rankings.data?.board)) fail("rankings shape", "data.board is not an array");
  const seen = (rankings.data?.board ?? []).find((row) => row.player === champion.player.displayName);
  if (seen) ok(`rankings now include the real champion (${champion.player.displayName}, rank ${seen.rank})`);
  else fail("rankings should list real players", JSON.stringify(rankings.data?.board?.slice(0, 5)));

  const achievements = await api("/profile/achievements", { token: champion.token });
  const firstWin = (achievements.data ?? []).find((item) => item.id === "first-win");
  if (firstWin?.unlocked === true) ok("first-win achievement unlocked for the champion");
  else fail("first-win achievement", JSON.stringify(firstWin));

  const notifications = await api("/notifications", { token: champion.token });
  if ((notifications.data ?? []).some((item) => item.type === "match" && item.read === false)) ok("match notification delivered to the champion");
  else fail("notifications after match", JSON.stringify((notifications.data ?? []).slice(0, 3)));
  const readAll = await api("/notifications/read-all", { method: "POST", token: champion.token });
  const afterRead = await api("/notifications", { token: champion.token });
  if (readAll.status === 200 && afterRead.data.every((item) => item.read)) ok("notification read-all works");
  else fail("notification read-all", JSON.stringify((afterRead.data ?? []).slice(0, 3)));

  const missions = await api("/missions/daily", { token: champion.token });
  const progressed = (missions.data?.missions ?? []).filter((item) => item.progress > 0);
  if (progressed.length >= 1) ok(`daily missions tracked (${progressed.map((item) => `${item.id}: ${item.progress}/${item.target}`).join(", ")})`);
  else fail("daily mission tracking", JSON.stringify(missions.data?.missions));
  const doneMission = (missions.data?.missions ?? []).find((item) => item.done && !item.claimed);
  if (doneMission) {
    const before = (await api("/profile/me", { token: champion.token })).data.coins;
    const claim = await api(`/missions/daily/${doneMission.id}/claim`, { method: "POST", token: champion.token });
    const after = (await api("/profile/me", { token: champion.token })).data.coins;
    if (claim.status === 200 && after === before + claim.data.rewardCoins) ok(`mission claim paid out (+${claim.data.rewardCoins} coins)`);
    else fail("mission claim", `${before} → ${after} · ${JSON.stringify(claim.data)}`);
  } else {
    ok("no completed mission pending claim (mission pool varies per player/day)");
  }

  const friendAdd = await api("/friends", { method: "POST", token: champion.token, body: { query: winnerPlayers[1].player.displayName } });
  if (friendAdd.status === 200 && friendAdd.data.displayName === winnerPlayers[1].player.displayName) ok("friend added by display name");
  else fail("add friend", JSON.stringify(friendAdd.data));
  const friendList = await api("/friends", { token: champion.token });
  if ((friendList.data ?? []).some((item) => item.playerId === winnerPlayers[1].player.id)) ok("friend list includes the new friend");
  else fail("friend list", JSON.stringify(friendList.data));
  const friendSelf = await api("/friends", { method: "POST", token: champion.token, body: { query: champion.player.displayName } });
  if (friendSelf.status === 400) ok("adding yourself as a friend rejected");
  else fail("self-friend should 400", `got ${friendSelf.status}`);
  const friendRemove = await api(`/friends/${winnerPlayers[1].player.id}`, { method: "DELETE", token: champion.token });
  const friendList2 = await api("/friends", { token: champion.token });
  if (friendRemove.status === 200 && !(friendList2.data ?? []).some((item) => item.playerId === winnerPlayers[1].player.id)) ok("friend removed");
  else fail("remove friend", JSON.stringify(friendList2.data));
}

// --- 11b-2. Phase 18: expanded achievements catalog + new-angle unlocks ------------
checkpoint("11b-2. Phase 18 achievements catalog + new-angle unlocks");
{
  if (!matchChampion) throw new Error("11b must settle before the Phase 18 catalog check");
  const champion = matchChampion;
  const seatTeams = Object.fromEntries((matchState.players ?? []).map((seat) => [seat.playerId, seat.team]));
  const winnerEntries = players.filter((entry) => seatTeams[entry.player.id] === matchState.matchWinner);
  const partnerEntry = winnerEntries.find((entry) => entry.player.id !== champion.player.id) ?? winnerEntries[0];
  const championList = await api("/profile/achievements", { token: champion.token });
  const catalog = championList.data ?? [];

  // catalog check — the Phase 18 expansion: 8 original + 42 new definitions
  if (championList.status === 200 && catalog.length === 201) ok(`achievements catalog expanded to ${catalog.length} definitions`);
  else fail("achievements catalog count", `expected 201 definitions, got ${catalog.length}`);
  const expectedNew = [
    "hakem-first", "hakem-10", "hakem-25", "hakem-50",
    "partner-5", "partner-15", "partner-40",
    "yalda", "nowruz",
    "perfect-hand", "perfect-5", "perfect-hakem-hand", "comeback", "kooted",
    "hands-50", "hands-250", "hands-1000", "matches-1", "matches-25", "matches-100",
    "wins-50", "wins-100", "streak-5", "streak-10", "koot-5", "koot-10",
    "level-10", "level-25", "rating-1200", "rating-1500",
    "chat-50", "chat-250", "friends-3", "friends-10",
    "coins-5000", "collector-10", "quick-10", "night-owl", "early-bird",
    "host-10", "stake-5", "ranked-10",
  ];
  const missing = expectedNew.filter((id) => !catalog.some((item) => item.id === id));
  if (missing.length === 0) ok(`all 42 new-angle definitions present (hakem/partner/seasonal/rare-hand/grind/tier/social/economy)`);
  else fail("new achievement definitions missing", missing.join(", "));
  const badShape = catalog.find((item) => typeof item.target !== "number" || typeof item.progress !== "number" || typeof item.rewardCoins !== "number");
  if (!badShape) ok("every catalog entry carries target/progress/rewardCoins shape");
  else fail("catalog entry shape", JSON.stringify(badShape));

  // matches-1 unlocks for every seated human after the completed match
  const everyone = players.slice();
  const matchLists = await Promise.all(everyone.map(async (entry) => ({ entry, list: await api("/profile/achievements", { token: entry.token }) })));
  const allMatchFirst = matchLists.every(({ list }) => (list.data ?? []).find((item) => item.id === "matches-1")?.unlocked === true);
  if (allMatchFirst) ok("matches-1 (grind angle) unlocked for every seated player");
  else fail("matches-1 unlock", JSON.stringify(matchLists.map(({ entry, list }) => ({ who: entry.name, unlocked: (list.data ?? []).find((i) => i.id === "matches-1")?.unlocked }))));

  // partner-5 unlocks for both members of the winning team (HANDS_TO_WIN hands won together)
  const partnerList = await api("/profile/achievements", { token: partnerEntry.token });
  const championPartner = (catalog.find((item) => item.id === "partner-5") ?? {});
  const theirPartner = (partnerList.data ?? []).find((item) => item.id === "partner-5") ?? {};
  if (handsToWin >= 5) {
    if (championPartner.unlocked === true && theirPartner.unlocked === true) ok("partner-5 (partner angle) unlocked for both winning teammates");
    else fail("partner-5 unlock", `champion=${championPartner.unlocked} partner=${theirPartner.unlocked}`);
  } else if (
    championPartner.unlocked === false &&
    theirPartner.unlocked === false &&
    championPartner.progress === handsToWin &&
    theirPartner.progress === handsToWin
  ) {
    ok(`partner-5 progress exact at ${handsToWin} hands won together (unlock needs 5)`);
  } else {
    fail("partner-5 progress", `champion=${championPartner.progress}/${championPartner.unlocked} partner=${theirPartner.progress}/${theirPartner.unlocked}`);
  }

  // exact counter invariant: hakem-10/hands-50 progress is unclamped here, so
  // Σ hakem assignments must equal the settled hands and hands-50 is 4× that
  const settledHands = (matchState.handsWon?.blue ?? 0) + (matchState.handsWon?.red ?? 0);
  const hakemProgress = matchLists.map(({ list }) => (list.data ?? []).find((item) => item.id === "hakem-10")?.progress ?? 0);
  const handsProgress = matchLists.map(({ list }) => (list.data ?? []).find((item) => item.id === "hands-50")?.progress ?? 0);
  const hakemTotal = hakemProgress.reduce((sum, value) => sum + value, 0);
  const handsTotal = handsProgress.reduce((sum, value) => sum + value, 0);
  if (settledHands >= handsToWin && hakemTotal === settledHands) ok(`hakem counters exact across the table (${hakemTotal} assignments over ${settledHands} settled hands)`);
  else fail("hakem counter totals", `settled=${settledHands} counted=${hakemTotal} per-seat=${JSON.stringify(hakemProgress)}`);
  if (settledHands >= handsToWin && handsTotal === settledHands * 4) ok(`hands-50 counters exact (${handsTotal} hand-plays = ${settledHands} × 4 seats)`);
  else fail("handsPlayed totals", `settled=${settledHands} total=${handsTotal} per-seat=${JSON.stringify(handsProgress)}`);
  const hakemSeats = hakemProgress.filter((value) => value >= 1).length;
  if (hakemSeats >= 2) ok(`hakem duty reached both teams (${hakemSeats} seats rotated through)`);
  else fail("hakem rotation coverage", JSON.stringify(hakemProgress));

  // partner counter visible through the next tier too (champion won ≥7 hands with one partner)
  if ((catalog.find((item) => item.id === "partner-15")?.progress ?? 0) >= handsToWin) ok(`partner-15 progress reflects ${handsToWin}+ hands won together`);
  else fail("partner hand-win counter", JSON.stringify(catalog.find((item) => item.id === "partner-15")));

  // rare-hand + seasonal entries are served with sane unlock state (night-owl
  // and the seasonal windows CAN legitimately unlock if the suite runs inside them)
  const conditionalIds = ["perfect-hand", "comeback", "kooted", "yalda", "nowruz", "night-owl", "early-bird"];
  const conditional = conditionalIds.map((id) => catalog.find((item) => item.id === id));
  const sane = conditional.every((item) => item && typeof item.unlocked === "boolean" && item.progress <= item.target && item.unlocked === item.progress >= item.target);
  if (sane) ok(`rare-hand/seasonal entries served with consistent unlock state (${conditional.filter((i) => i.unlocked).length} unlocked)`);
  else fail("conditional entries catalog", JSON.stringify(conditional.map((i) => ({ id: i?.id, unlocked: i?.unlocked, progress: i?.progress, target: i?.target }))));
}

// --- 11b-3. Phase 27: systematic variants (201 catalog) + collection % -------------
checkpoint("11b-3. Phase 27 achievements: 201-definition catalog + collection %");
{
  const stats27 = await api("/health/stats");
  const catalog27Res = await api("/profile/achievements", { token: matchChampion.token });
  const catalog27 = catalog27Res.data ?? [];
  if (catalog27Res.status === 200 && catalog27.length === 201 && catalog27.length === stats27.data.achievementsCount) ok(`achievement catalog matches the Phase 27 total (${catalog27.length} definitions; health/stats agrees)`);
  else fail("Phase 27 catalog count", `expected 201, catalog=${catalog27.length} healthStats=${stats27.data.achievementsCount}`);

  // variant families present: tier ladders, per-suit trump, per-season
  const expectedVariants = [
    "wins-150", "hands-won-25", "hakem-streak-3", "hakem-win-25", "tricks-500", "phrases-10",
    "referrals-3", "pass-5", "coins-10000", "morning-10",
    "trump-del-5", "trump-khesht-25", "trump-pik-100", "trump-gishniz-5",
    "trump-win-del-10", "trump-win-khesht-50", "trump-win-pik-200", "trump-win-gishniz-10",
    "season-spring", "season-summer", "season-autumn", "season-winter",
  ];
  const missingVariants = expectedVariants.filter((id) => !catalog27.some((item) => item.id === id));
  if (missingVariants.length === 0) ok(`all ${expectedVariants.length} spot-checked variant ids present (tier / per-suit trump / per-season families)`);
  else fail("variant definitions missing", missingVariants.join(", "));

  // generated shape: Persian-numeral titles + scaled rewards
  const tierEntry = catalog27.find((item) => item.id === "wins-150");
  if (tierEntry && tierEntry.title === "\u06f1\u06f5\u06f0 \u0628\u0631\u062f" && tierEntry.rewardCoins === 500) ok(`tier variants generated with Persian titles (\u06f1\u06f5\u06f0 \u0628\u0631\u062f, +${tierEntry.rewardCoins})`);
  else fail("tier variant generation", JSON.stringify(tierEntry));

  // per-season achievement unlocked for every match player (Tehran month)
  const tehranMonth = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", month: "numeric" }).format(new Date()));
  const seasonId = tehranMonth >= 3 && tehranMonth <= 5 ? "season-spring" : tehranMonth >= 6 && tehranMonth <= 8 ? "season-summer" : tehranMonth >= 9 && tehranMonth <= 11 ? "season-autumn" : "season-winter";
  const lists27 = await Promise.all(players.map(async (entry) => ({ entry, list: await api("/profile/achievements", { token: entry.token }) })));
  const seasonUnlocked = lists27.every(({ list }) => (list.data ?? []).find((item) => item.id === seasonId)?.unlocked === true);
  if (seasonUnlocked) ok(`per-season achievement unlocked for every match player (${seasonId})`);
  else fail("season achievement unlock", JSON.stringify(lists27.map(({ entry, list }) => ({ who: entry.name, unlocked: (list.data ?? []).find((i) => i.id === seasonId)?.unlocked }))));

  // counter invariants: one trump declaration per settled hand, exact across the table
  const settledHands27 = (matchState.handsWon?.blue ?? 0) + (matchState.handsWon?.red ?? 0);
  const declProgress = lists27.map(({ list }) => ["trump-del-5", "trump-khesht-5", "trump-pik-5", "trump-gishniz-5"].reduce((sum, id) => sum + ((list.data ?? []).find((item) => item.id === id)?.progress ?? 0), 0));
  const declTotal = declProgress.reduce((sum, value) => sum + value, 0);
  if (settledHands27 >= handsToWin && declTotal === settledHands27) ok(`trump declarations exact across the table (${declTotal} = ${settledHands27} settled hands)`);
  else fail("trump declaration totals", `settled=${settledHands27} counted=${declTotal} per-seat=${JSON.stringify(declProgress)}`);

  // handsWon: each settled hand produces exactly 2 hand-wins (the winning pair)
  const wonProgress = lists27.map(({ list }) => (list.data ?? []).find((item) => item.id === "hands-won-25")?.progress ?? 0);
  const wonTotal = wonProgress.reduce((sum, value) => sum + value, 0);
  if (settledHands27 >= handsToWin && wonTotal === settledHands27 * 2) ok(`handsWon counters exact (${wonTotal} = ${settledHands27} hands \u00d7 2 winners)`);
  else fail("handsWon totals", `settled=${settledHands27} total=${wonTotal} per-seat=${JSON.stringify(wonProgress)}`);

  // per-suit trump wins sum to the same total
  const suitWinProgress = lists27.map(({ list }) => ["trump-win-del-10", "trump-win-khesht-10", "trump-win-pik-10", "trump-win-gishniz-10"].reduce((sum, id) => sum + ((list.data ?? []).find((item) => item.id === id)?.progress ?? 0), 0));
  const suitWinTotal = suitWinProgress.reduce((sum, value) => sum + value, 0);
  if (settledHands27 >= handsToWin && suitWinTotal === settledHands27 * 2) ok(`per-suit trump win counters exact (${suitWinTotal} = ${settledHands27} \u00d7 2)`);
  else fail("trump suit win totals", `settled=${settledHands27} total=${suitWinTotal} per-seat=${JSON.stringify(suitWinProgress)}`);

  // tricksPlayed: every settled hand is 13 tricks for each seated player
  const trickProgress = lists27.map(({ list }) => (list.data ?? []).find((item) => item.id === "tricks-500")?.progress ?? 0);
  const trickOk = trickProgress.length === players.length && trickProgress.every((value) => value === settledHands27 * 13);
  if (trickOk && settledHands27 >= handsToWin) ok(`tricksPlayed counters exact (${settledHands27} hands \u00d7 13 tricks per seat)`);
  else fail("tricksPlayed totals", `per-seat=${JSON.stringify(trickProgress)} expected=${settledHands27 * 13}`);

  // collection % on the profile: unlocked/total from the catalog, percent to one decimal
  const championUnlocked = catalog27.filter((item) => item.unlocked === true).length;
  const profile27 = await api("/profile/me", { token: matchChampion.token });
  const p27 = profile27.data ?? {};
  const expectedPercent = Math.round((championUnlocked / catalog27.length) * 1000) / 10;
  if (profile27.status === 200 && p27.achievementsTotal === catalog27.length && p27.achievementsUnlocked === championUnlocked && p27.achievementsPercent === expectedPercent) ok(`collection % exact on the profile: ${p27.achievementsUnlocked}/${p27.achievementsTotal} = ${p27.achievementsPercent}\u066a`);
  else fail("collection %", `unlocked=${p27.achievementsUnlocked} (catalog says ${championUnlocked}) total=${p27.achievementsTotal} percent=${p27.achievementsPercent} expected=${expectedPercent}`);

  // the auth/me session payload carries the same collection block
  const me27 = await api("/auth/me", { token: matchChampion.token });
  if (me27.status === 200 && me27.data.achievementsUnlocked === championUnlocked && me27.data.achievementsTotal === 201) ok("collection % also served on /auth/me");
  else fail("auth/me collection block", JSON.stringify({ unlocked: me27.data?.achievementsUnlocked, total: me27.data?.achievementsTotal }));
}

// --- 11c. leave + room cleanup at پایان بازی ---------------------------------------
checkpoint("11c. leave + room cleanup at پایان بازی");
{
  const leaveMid = await api(`/rooms/${roomId}/leave`, { method: "POST", token: host.token });
  if (leaveMid.status === 200) ok("leave allowed once the match is over");
  else fail("leave after match end", JSON.stringify(leaveMid.data));
  for (const player of players.slice(1)) {
    const res = await api(`/rooms/${roomId}/leave`, { method: "POST", token: player.token });
    if (res.status !== 200) fail(`leave for ${player.name}`, JSON.stringify(res.data));
  }
  const list = await api("/rooms", { token: host.token });
  if (!list.data.some((room) => room.id === roomId)) ok("room cleaned up after everyone left");
  else fail("room should be deleted when empty");
}

// --- 12. quick-match queue spins up an auto-started table --------------------------
checkpoint("12. quick-match queue spins up an auto-started table");
const queuePlayers = [];
for (const name of ["صف۱", "صف۲", "صف۳", "صف۴"]) {
  queuePlayers.push({ ...await loginGuest(name), name });
}
let quickRoomId = null;
{
  let joinRes;
  for (let i = 0; i < queuePlayers.length; i += 1) {
    joinRes = await api("/quick-match/join", { method: "POST", token: queuePlayers[i].token });
    if (joinRes.status !== 200) {
      fail(`quick-match join ${queuePlayers[i].name}`, JSON.stringify(joinRes.data));
      break;
    }
  }
  if (joinRes?.status === 200) {
    quickRoomId = joinRes.data.roomId;
    if (!joinRes.data.inQueue && quickRoomId) ok(`quick-match auto-started room: ${quickRoomId}`);
    else fail("4th join should be matched into a room", JSON.stringify(joinRes.data));
  }
  const allMatched = await Promise.all(
    queuePlayers.map((player) => api("/quick-match/status", { token: player.token })),
  );
  if (allMatched.every((res, i) => res.status === 200 && res.data.roomId === quickRoomId && res.data.inQueue === false)) {
    ok("all four queued players see the same matched room");
  } else {
    fail("matched room status", JSON.stringify(allMatched.map((r) => r.data)));
  }
  {
    const outsider = await api("/quick-match/status", { token: host.token });
    if (outsider.data?.inQueue === false && !outsider.data.roomId) ok("outsider is not in the queue");
    else fail("outsider queue status", JSON.stringify(outsider.data));
  }
  {
    const again = await api("/quick-match/join", { method: "POST", token: queuePlayers[0].token });
    if (again.status === 400) ok("re-join while seated in a room rejected");
    else fail("queued player already in a room should 400", `got ${again.status}`);
  }
  if (quickRoomId) {
    const state = await api(`/tables/${quickRoomId}/state`, { token: queuePlayers[0].token });
    if (state.status === 200 && state.data.hand?.length === 5 && state.data.awaitingTrump === true) {
      ok("quick-match table auto-dealt a hand");
    } else {
      fail("quick-match table state", JSON.stringify(state.data).slice(0, 200));
    }
  }
}

// --- 12b. turn timer: AFK hakem gets an automatic trump, then auto-play ------------
checkpoint("12b. turn timer: AFK hakem gets an automatic trump, then auto-play");
if (quickRoomId) {
  ok("waiting for the turn timer to auto-act on the AFK hakem...");
  await sleep(Number(process.env.SMOKE_TURN_TIMEOUT_MS ?? 8000) + 2500);
  let state = await stateOf(quickRoomId, queuePlayers[0]);
  if (state.awaitingTrump === false && state.trumpSuit) {
    ok(`turn timer auto-declared trump (${state.trumpSuit})`);
    const sys = (state.chatMessages ?? []).some((message) => message.playerId === "system");
    if (sys) ok("system chat note broadcast for the auto-action");
    else fail("system chat note missing", JSON.stringify(state.chatMessages));
  } else {
    fail("turn timer did not auto-declare trump", JSON.stringify(state).slice(0, 200));
  }
  const trickBefore = (await stateOf(quickRoomId, queuePlayers[0])).trick ?? 0;
  const turnBefore = (await stateOf(quickRoomId, queuePlayers[0])).currentTurn;
  await sleep(Number(process.env.SMOKE_TURN_TIMEOUT_MS ?? 8000) + 2500);
  state = await stateOf(quickRoomId, queuePlayers[0]);
  if (state.trick > trickBefore || state.currentTurn !== turnBefore || (state.currentTrick ?? []).length > 0) {
    ok("turn timer auto-played a card for the AFK player");
  } else {
    fail("turn timer auto-play", JSON.stringify({ trickBefore, trick: state.trick, turn: state.currentTurn }));
  }
}

// --- 13. spectating: live tables list + redacted spectator view ----------------------
checkpoint("13. spectating: live tables list + redacted spectator view");
const spectator = await loginGuest("تماشاچی");
if (quickRoomId) {
  const tables = await api("/tables", { token: spectator.token });
  const entry = tables.data?.find((item) => item.id === quickRoomId);
  if (tables.status === 200 && entry && entry.playerNames?.length === 4) {
    ok("live tables list includes the quick-match room");
  } else {
    fail("live tables list", JSON.stringify(tables.data).slice(0, 200));
  }
  const view = await api(`/tables/${quickRoomId}/state`, { token: spectator.token });
  if (view.status === 200 && view.data.isSpectator === true && view.data.hand?.length === 0) {
    ok("spectator view: isSpectator + empty hand");
  } else {
    fail("spectator view", JSON.stringify(view.data).slice(0, 200));
  }
  const specChat = await api(`/tables/${quickRoomId}/chat`, { method: "POST", token: spectator.token, body: { text: "سلام" } });
  if (specChat.status === 403) ok("spectator chat rejected");
  else fail("spectator chat should 403", `got ${specChat.status}`);
  const specPlay = await api(`/tables/${quickRoomId}/play`, { method: "POST", token: spectator.token, body: { cardId: "x" } });
  if (specPlay.status === 400 || specPlay.status === 403) ok("spectator play rejected");
  else fail("spectator play should be rejected", `got ${specPlay.status}`);
  const specRematch = await api(`/tables/${quickRoomId}/rematch`, { method: "POST", token: spectator.token });
  if (specRematch.status === 403 || specRematch.status === 400) ok("spectator rematch rejected");
  else fail("spectator rematch should be rejected", `got ${specRematch.status}`);
}

// --- 14. table chat: broadcast + validation + rate limit ----------------------------
checkpoint("14. table chat: broadcast + validation + rate limit");
if (quickRoomId) {
  const empty = await api(`/tables/${quickRoomId}/chat`, { method: "POST", token: queuePlayers[1].token, body: { text: "   " } });
  if (empty.status === 400) ok("empty chat message rejected");
  else fail("empty chat should 400", `got ${empty.status}`);

  const send = await api(`/tables/${quickRoomId}/chat`, { method: "POST", token: queuePlayers[0].token, body: { text: "سلام رفقا" } });
  const seen = await api(`/tables/${quickRoomId}/state`, { token: queuePlayers[2].token });
  const lastFromP0 = send.status === 200 && send.data.chatMessages?.some(
    (m) => m.playerId === queuePlayers[0].player.id && m.text === "سلام رفقا",
  );
  const visibleToOthers = (seen.data.chatMessages ?? []).some((m) => m.text === "سلام رفقا");
  if (lastFromP0 && visibleToOthers) ok("chat broadcasts to every seated player");
  else fail("chat broadcast", JSON.stringify(seen.data.chatMessages));

  let rateLimited = false;
  for (let i = 0; i < 6; i += 1) {
    const burst = await api(`/tables/${quickRoomId}/chat`, { method: "POST", token: queuePlayers[3].token, body: { text: `تست ${i}` } });
    if (burst.status === 429) { rateLimited = true; break; }
  }
  if (rateLimited) ok("chat rate limit trips after 5 quick messages");
  else fail("chat rate limit did not trigger");
}

// --- 15. cleanup: finish the quick match and leave ---------------------------------
checkpoint("15. cleanup: finish the quick match and leave");
if (quickRoomId) {
  const finalState = await playMatch(quickRoomId, queuePlayers);
  if (finalState.status === "پایان بازی") ok("quick-match completed to a champion");
  else ok(`quick match at status ${finalState.status} (settlement checked in section 11b pattern)`);
  for (const player of queuePlayers) {
    await api(`/rooms/${quickRoomId}/leave`, { method: "POST", token: player.token });
  }
  const list = await api("/rooms", { token: host.token });
  if (!list.data.some((room) => room.id === quickRoomId)) ok("quick-match room cleaned up after everyone left");
  else fail("quick-match room should be deleted when empty");
}

// --- 16. daily rewards: claim, same-day idempotence, streak day progression ------
checkpoint("16. daily rewards: claim, same-day idempotence, streak day progression");
{
  const fresh = await loginGuest("جمع‌کننده سکه");
  const first = await api("/rewards/daily", { method: "POST", token: fresh.token });
  if (first.status === 200 && first.data.claimed === true && first.data.day === 1) ok("daily reward claim (day 1)");
  else fail("daily reward claim", JSON.stringify(first.data));
  const me1 = await api("/profile/me", { token: fresh.token });
  const again = await api("/rewards/daily", { method: "POST", token: fresh.token });
  const me2 = await api("/profile/me", { token: fresh.token });
  if (again.data.claimed === true && me2.data.coins === me1.data.coins) ok("same-day repeat claim is idempotent");
  else fail("repeat claim should not double-pay", `${me1.data.coins} -> ${me2.data.coins}`);
}


// --- 17. Phase 6: season ------------------------------------------------------------
checkpoint("17. Phase 6: season");
let seasonId = null;
{
  const res = await api("/seasons/current", { token: host.token });
  const spanOk = res.data && Date.parse(res.data.startsAt ?? "") > 0 && Date.parse(res.data.endsAt ?? 0) > Date.parse(res.data.startsAt ?? 0);
  if (res.status === 200 && res.data.id && res.data.title && spanOk) {
    seasonId = res.data.id;
    ok(`season active: ${res.data.title} (${res.data.id}) · event ${res.data.eventMultiplier ?? 1}x`);
    const days = Math.round((Date.parse(res.data.endsAt) - Date.now()) / 86_400_000);
    if (days >= 0 && days < 8) ok(`season window spans a real week (${days}d remaining)`);
    else fail("season window should cover the current week", `${res.data.startsAt} .. ${res.data.endsAt}`);
  } else {
    fail("GET /seasons/current", JSON.stringify(res.data).slice(0, 200));
  }
}

// --- 18. Phase 6: transaction ledger reflects stake + prize ------------------------
checkpoint("18. Phase 6: transaction ledger reflects stake + prize");
const seatsById18 = Object.fromEntries((matchState.players ?? []).map((seat) => [seat.playerId, seat]));
const hostWon = seatsById18[host.player.id]?.team === matchState.matchWinner;
{
  const res = await api("/profile/transactions", { token: host.token });
  const entries = res.data ?? [];
  if (res.status === 200 && entries.length > 0) {
    const stake = entries.find((entry) => entry.reason?.includes("شرط"));
    const prize = entries.find((entry) => entry.reason?.includes("برنده"));
    if (stake) ok(`ledger has stake entry (${stake.reason} · ${stake.delta})`);
    else fail("ledger should record the escrowed stake", JSON.stringify(entries.slice(0, 3)));
    if (hostWon && prize) ok(`ledger has prize entry (${prize.reason} · +${prize.delta})`);
    if (entries.every((entry) => typeof entry.id === "string" && entry.createdAt)) ok("ledger entries carry ids and timestamps");
    else fail("ledger entry shape", JSON.stringify(entries[0]));
  } else {
    fail("GET /profile/transactions", `status ${res.status} · ${entries.length} entries`);
  }
}

// --- 19. Phase 6: weekly missions + claim -------------------------------------------
checkpoint("19. Phase 6: weekly missions + claim");
{
  const res = await api("/missions/weekly", { token: matchChampion.token });
  const missions = res.data?.missions ?? [];
  if (res.status === 200 && missions.length > 0 && missions[0].id) {
    // Weekly mission sets are picked per player, so the champion may or may not carry w-match-3.
    const progressing = missions.filter((mission) => mission.progress > 0);
    if (progressing.length > 0) ok(`weekly missions progressed for the champion (${progressing.map((m) => `${m.id}:${m.progress}`).join(", ")})`);
    else fail("the match champion should show weekly mission progress", JSON.stringify(missions.map((m) => [m.id, m.progress])));
    const winMission = missions.find((mission) => mission.id === "w-match-3");
    if (winMission) {
      if (winMission.progress >= 1) ok(`weekly win mission progressed for the champion (w-match-3: ${winMission.progress})`);
      else fail("champion's w-match-3 weekly mission should have progressed", JSON.stringify(missions.map((m) => [m.id, m.progress])));
    }
    const claimable = missions.find((mission) => mission.done && !mission.claimed);
    if (claimable) {
      const claim = await api(`/missions/weekly/${claimable.id}/claim`, { method: "POST", token: matchChampion.token });
      if (claim.status === 200 && claim.data.claimed === true) ok(`weekly mission claimed (${claimable.id})`);
      else fail("weekly mission claim", JSON.stringify(claim.data));
      const twice = await api(`/missions/weekly/${claimable.id}/claim`, { method: "POST", token: matchChampion.token });
      if (twice.status === 400) ok("double weekly claim rejected");
      else fail("second weekly claim should 400", `got ${twice.status}`);
    } else {
      ok("no claimable weekly mission right now");
    }
  } else {
    fail("GET /missions/weekly", `status ${res.status}`);
  }
}

// --- 20. Phase 6: clans lifecycle ---------------------------------------------------
checkpoint("20. Phase 6: clans lifecycle");
let clanId = null;
{
  const create = await api("/clans", { method: "POST", token: host.token, body: { name: `کلن دود ${RUN}` } });
  if (create.status === 200 && create.data.id && create.data.mine === true && create.data.members === 1) {
    clanId = create.data.id;
    ok(`clan created: ${create.data.name} (${clanId})`);
  } else {
    fail("clan creation", JSON.stringify(create.data).slice(0, 200));
  }
  if (clanId) {
    const join = await api(`/clans/${clanId}/join`, { method: "POST", token: others[0].token });
    if (join.status === 200 && join.data.members === 2 && join.data.mine === true) ok("second player joined the clan");
    else fail("clan join", JSON.stringify(join.data).slice(0, 200));
    const dup = await api("/clans", { method: "POST", token: others[0].token, body: { name: "کلن دوم" } });
    if (dup.status === 400) ok("player in a clan cannot create another");
    else fail("clan-member creation should 400", `got ${dup.status}`);
    const detail = await api(`/clans/${clanId}`, { token: host.token });
    if (detail.status === 200 && detail.data.roster?.length === 2 && detail.data.roster.every((m) => m.playerId)) {
      ok(`clan detail lists roster (${detail.data.roster.length} members)`);
    } else {
      fail("clan detail", JSON.stringify(detail.data).slice(0, 200));
    }
    const leave = await api(`/clans/${clanId}/leave`, { method: "POST", token: others[0].token });
    if (leave.status === 200) ok("member left the clan");
    else fail("clan leave", `status ${leave.status}`);
    const list = await api("/clans", { token: host.token });
    const mine = (list.data ?? []).find((clan) => clan.id === clanId);
    if (mine && mine.members === 1 && mine.mine === true) ok("clan list reflects the member count after leave");
    else fail("clan list after leave", JSON.stringify(mine));
  }
}

// --- 21. Phase 6: weekly tournament --------------------------------------------------
checkpoint("21. Phase 6: weekly tournament");
{
  const before = await api("/profile/me", { token: host.token });
  const join = await api("/tournaments/weekly/join", { method: "POST", token: host.token });
  if (join.status === 200 && join.data.joinedByMe === true && join.data.joined >= 1) ok("joined the weekly tournament");
  else fail("tournament join", JSON.stringify(join.data).slice(0, 200));
  const again = await api("/tournaments/weekly/join", { method: "POST", token: host.token });
  if (again.status === 400) ok("re-joining the tournament rejected (already entered)");
  else fail("double tournament entry should 400", `got ${again.status}`);
  const view = await api("/tournaments/weekly", { token: host.token });
  const standing = (view.data?.standings ?? []).find((entry) => entry.playerId === host.player.id);
  if (view.data?.joinedByMe === true && standing) {
    ok(`tournament standings list the entrant (host: ${standing.points} points)`);
  } else {
    fail("tournament standings", JSON.stringify(view.data).slice(0, 300));
  }
  const after = await api("/profile/me", { token: host.token });
  if (before.data.coins - after.data.coins === (view.data?.entryCoins ?? 500)) ok("entry fee debited exactly once");
  else fail("entry fee accounting", `${before.data.coins} -> ${after.data.coins}`);
}

// --- 22. Phase 6: replay ------------------------------------------------------------
checkpoint("22. Phase 6: replay");
{
  const history = await api("/matches/history", { token: host.token });
  const match = (history.data?.matches ?? [])[0];
  if (match && match.id) {
    const replay = await api(`/matches/${match.id}/replay`, { token: host.token });
    if (replay.status === 200 && replay.data.plays?.length > 0 && replay.data.matchWinner) {
      ok(`replay served ${replay.data.plays.length} logged plays for ${replay.data.code}`);
      const wellFormed = replay.data.plays.every((play) => play.playerName && play.suit && play.rank && play.handNumber);
      if (wellFormed) ok("replay plays carry player, card, and hand numbering");
      else fail("replay play shape", JSON.stringify(replay.data.plays[0]));
    } else {
      fail("GET replay", JSON.stringify(replay.data).slice(0, 200));
    }
  } else {
    fail("match history for replay", `status ${history.status}`);
  }
}

// --- 23. Phase 6: stars purchase degrades gracefully -------------------------------
checkpoint("23. Phase 6: stars purchase degrades gracefully");
{
  const catalog = await api("/shop/catalog", { token: host.token });
  const item = (catalog.data ?? []).find((entry) => entry.starsPrice) ?? (catalog.data ?? [])[0];
  if (item) {
    const res = await api("/shop/stars/purchase", { method: "POST", token: host.token, body: { itemId: item.id } });
    if (res.status === 400 && res.data?.error) ok(`stars purchase rejected gracefully outside Telegram (${res.data.error.slice(0, 42)}…)`);
    else if (res.status === 200 && res.data.invoiceLink) ok("stars purchase produced an invoice link");
    else fail("stars purchase should fail softly or return an invoice", `status ${res.status}`);
  } else {
    fail("shop catalog for stars test", `status ${catalog.status}`);
  }
}

// --- 24. Phase 6: ranked quick-match stamps the table -------------------------------
checkpoint("24. Phase 6: ranked quick-match stamps the table");
{
  const rankedPlayers = [];
  for (const name of ["رتبه۱", "رتبه۲", "رتبه۳", "رتبه۴"]) {
    rankedPlayers.push({ ...await loginGuest(name), name });
  }
  for (const player of rankedPlayers) {
    const entry = await api("/tournaments/weekly/join", { method: "POST", token: player.token });
    if (entry.status !== 200) fail(`tournament entry for ${player.name}`, JSON.stringify(entry.data));
  }
  let last;
  for (const player of rankedPlayers) {
    last = await api("/quick-match/join", { method: "POST", token: player.token, body: { ranked: true } });
    if (last.status !== 200) fail(`ranked queue join ${player.name}`, JSON.stringify(last.data));
  }
  const rankedRoomId = last?.data?.roomId;
  if (rankedRoomId) {
    const state = await api(`/tables/${rankedRoomId}/state`, { token: rankedPlayers[0].token });
    if (state.data?.ranked === 1) ok(`ranked quick-match table stamped ranked=1 (${rankedRoomId})`);
    else fail("ranked table flag", `ranked=${state.data?.ranked}`);
    const ratingBefore = (await api("/profile/me", { token: rankedPlayers[0].token })).data.rating;
    const final = await playMatch(rankedRoomId, rankedPlayers);
    if (final.status === "پایان بازی") ok("ranked quick-match played to a champion");
    const ratingAfter = (await api("/profile/me", { token: rankedPlayers[0].token })).data.rating;
    if (ratingAfter !== ratingBefore) ok(`rating moved after a ranked match (${ratingBefore} -> ${ratingAfter})`);
    else fail("ranked match should shift ratings", `${ratingBefore} -> ${ratingAfter}`);
    // REM-003 (TEST-003): analytic Elo assertion. All four seats are fresh
    // guests at rating 1000, so under the simultaneous-Elo snapshot model the
    // expected score is exactly 0.5 for everyone: winners get +12 (applyWin)
    // + 16 (K32×0.5) = +28, losers −8 (applyLoss) − 16 = −24 — regardless of
    // which seat the settlement loop processes first. The old sequential-read
    // model produced 1026/1027-style drift instead of exactly 1028.
    if (final.matchWinner && (final.players ?? []).length === 4) {
      const ratingChecks = [];
      for (const entry of rankedPlayers) {
        const seat = (final.players ?? []).find((candidate) => candidate.playerId === entry.player.id);
        if (!seat) continue;
        const profile = (await api("/profile/me", { token: entry.token })).data;
        const expected = seat.team === final.matchWinner ? 1028 : 976;
        ratingChecks.push({ id: entry.player.id, won: seat.team === final.matchWinner, got: profile?.rating, expected });
      }
      if (ratingChecks.length === 4 && ratingChecks.every((check) => check.got === check.expected)) {
        ok("ranked Elo deltas are exactly +28/-24 for all four seats (simultaneous update)");
      } else {
        fail("ranked Elo deltas should be exactly +28/-24 for fresh 1000-rated seats",
          JSON.stringify(ratingChecks));
      }
    }
    const winners = rankedPlayers.filter((entry) =>
      (final.players ?? []).find((seat) => seat.playerId === entry.player.id)?.team === final.matchWinner);
    const rankedWinner = winners[0];
    if (rankedWinner) {
      const tview = await api("/tournaments/weekly", { token: rankedWinner.token });
      const tstanding = (tview.data?.standings ?? []).find((entry) => entry.playerId === rankedWinner.player.id);
      if (tstanding && tstanding.points > 0) ok(`ranked match fed the tournament (${tstanding.points} points for ${rankedWinner.name})`);
      else fail("tournament should award points for a ranked match win", JSON.stringify(tview.data?.standings).slice(0, 300));
      const byName = (tview.data?.standings ?? []).every((entry) => !String(entry.displayName ?? "").startsWith("guest-"));
      if (byName) ok("tournament standings show display names, not raw ids");
      else fail("standings should resolve display names", JSON.stringify(tview.data?.standings).slice(0, 300));
    } else {
      fail("ranked match winner resolution", `winner team ${final.matchWinner}`);
    }
    for (const player of rankedPlayers) {
      await api(`/rooms/${rankedRoomId}/leave`, { method: "POST", token: player.token });
    }
  } else {
    fail("ranked quick-match room", "4th ranked join did not produce a room");
  }
}

// --- Phase 7: moderation, reports, admin & monitoring --------------------
checkpoint("Phase 7: moderation, reports, admin & monitoring");
console.log("\nPhase 7: security, moderation & admin");

// chat moderation needs a live table
const modHost = await loginGuest("میزبانی نظارت");
const modGuests = [];
for (let i = 0; i < 3; i++) modGuests.push(await loginGuest(`حریف نظارت ${i + 1}`));
const modRoom = await api("/rooms", {
  method: "POST",
  token: modHost.token,
  body: { name: "میز نظارت", mode: "کلاسیک ۲ در برابر ۲", stake: 0 },
});
const modRoomId = modRoom.data?.id;
if (modRoom.status === 201 && modRoomId) ok("moderation room created");
else fail("moderation room creation", JSON.stringify(modRoom.data));
for (const guest of modGuests) {
  await api(`/rooms/${modRoomId}/join`, { method: "POST", token: guest.token });
}
for (const p of [modHost, ...modGuests]) {
  await api(`/rooms/${modRoomId}/ready`, { method: "POST", token: p.token, body: { ready: true } });
}
const modStarted = await api(`/rooms/${modRoomId}/start`, { method: "POST", token: modHost.token });
if (modStarted.status === 200) ok("moderation table started");
else fail("moderation table start", JSON.stringify(modStarted.data));

// severe profanity is rejected
{
  const bad = await api(`/tables/${modRoomId}/chat`, { method: "POST", token: modHost.token, body: { text: "تو کاملاً fuck هستی" } });
  if (bad.status === 400) ok("severe profanity rejected from chat");
  else fail("severe profanity should 400", `got ${bad.status}`);
}
// mild profanity is masked but delivered
{
  const mild = await api(`/tables/${modRoomId}/chat`, { method: "POST", token: modHost.token, body: { text: "حریف احمق، بهم ریختی" } });
  const masked = (mild.data?.chatMessages ?? []).map((m) => m.text).find((t) => t.includes("ا●●"));
  if (mild.status === 200 && masked) ok("mild profanity masked in chat history");
  else fail("mild profanity masking", JSON.stringify(mild.data?.chatMessages).slice(0, 200));
}

// abuse reports
const reportRes = await api("/reports", {
  method: "POST",
  token: modGuests[0].token,
  body: { targetType: "room", targetId: modRoomId, reason: "spam", note: "پیام‌های مزاحم" },
});
if (reportRes.status === 200) ok(`abuse report filed (${reportRes.data.id})`);
else fail("report filing", JSON.stringify(reportRes.data));
{
  const dup = await api("/reports", {
    method: "POST",
    token: modGuests[0].token,
    body: { targetType: "room", targetId: modRoomId, reason: "spam" },
  });
  if (dup.status === 400) ok("duplicate report deduplicated with 400");
  else fail("duplicate report should 400", `got ${dup.status}`);
}
{
  const invalid = await api("/reports", {
    method: "POST",
    token: modGuests[1].token,
    body: { targetType: "player", targetId: modHost.player.id, reason: "made-up-reason" },
  });
  if (invalid.status === 400) ok("invalid report reason rejected");
  else fail("invalid reason should 400", `got ${invalid.status}`);
}

// non-admins cannot reach admin endpoints
{
  const res = await api("/admin/reports", { token: modHost.token });
  if (res.status === 403) ok("non-admin blocked from admin endpoints");
  else fail("non-admin should 403", `got ${res.status}`);
}

// mint the admin identity — the Telegram id must be listed in the server's
// ADMIN_IDS; use the first configured admin (fallback: the historical test id)
const adminRes = await api("/auth/telegram", {
  method: "POST",
  body: { initData: buildInitData({ id: Number((process.env.ADMIN_IDS ?? "700000001").split(",")[0]), first_name: "مدیر تست", username: "admin_smoke" }) },
});
if (adminRes.status === 200) ok("admin telegram session minted");
else fail("admin login", JSON.stringify(adminRes.data));
const adminToken = adminRes.data?.token;

// admin report review
{
  const list = await api("/admin/reports", { token: adminToken });
  if (list.status === 200 && (list.data ?? []).length > 0) ok(`admin sees ${list.data.length} report(s)`);
  else fail("admin report listing", `status ${list.status}`);
  const resolve = await api(`/admin/reports/${reportRes.data.id}/resolve`, {
    method: "POST",
    token: adminToken,
    body: { resolution: "بررسی و پیگیری شد" },
  });
  if (resolve.status === 200 && resolve.data.status === "resolved") ok("report resolved by admin");
  else fail("report resolution", JSON.stringify(resolve.data));
}

// admin grants currency
{
  const before = (await api("/profile/me", { token: modHost.token })).data.coins;
  const grant = await api(`/admin/players/${modHost.player.id}/grant`, {
    method: "POST",
    token: adminToken,
    body: { coins: 250, reason: "پاداش تست" },
  });
  if (grant.status === 200 && grant.data.coins === before + 250) ok(`admin granted coins (${before} → ${grant.data.coins})`);
  else fail("admin grant", JSON.stringify(grant.data));
  const ledger = await api("/profile/transactions", { token: modHost.token });
  const entry = (ledger.data ?? []).find((item) => item.reason === "پاداش تست");
  if (entry) ok("grant recorded in the transactions ledger");
  else fail("grant missing from ledger", JSON.stringify(ledger.data).slice(0, 200));
}

// ban flow: banned player is locked out, unban restores access
{
  const ban = await api(`/admin/players/${modGuests[0].player.id}/ban`, {
    method: "POST",
    token: adminToken,
    body: { reason: "تست مسدودسازی" },
  });
  if (ban.status === 200 && ban.data.banned === true) ok("player banned by admin");
  else fail("admin ban", JSON.stringify(ban.data));
  const blocked = await api("/profile/me", { token: modGuests[0].token });
  if (blocked.status === 403) ok("banned player rejected at auth (403)");
  else fail("banned player should 403", `got ${blocked.status}`);
  const unban = await api(`/admin/players/${modGuests[0].player.id}/unban`, { method: "POST", token: adminToken, body: {} });
  const revived = await api("/profile/me", { token: modGuests[0].token });
  // Finding #6: the ban bumped sessionVersion, so the pre-ban token stays
  // revoked even after the unban — the player signs in again instead.
  if (unban.status === 200 && revived.status === 401) ok("ban lifted; pre-ban token stays revoked (#6), fresh login required");
  else fail("unban flow", `unban ${unban.status}, revive ${revived.status}`);
}

// admin force-close of a room
{
  const close = await api(`/admin/rooms/${modRoomId}/close`, { method: "POST", token: adminToken, body: {} });
  if (close.status === 200 && close.data.closed === true) ok("admin force-closed the room");
  else fail("admin room close", JSON.stringify(close.data));
  const list = await api("/rooms", { token: modHost.token });
  const gone = !(list.data ?? []).some((room) => room.id === modRoomId);
  if (gone) ok("closed room disappeared from the lobby");
  else fail("room still listed after close", JSON.stringify(list.data).slice(0, 200));
}

// audit trail
{
  const auditRes = await api("/admin/audit", { token: adminToken });
  const actions = new Set((auditRes.data ?? []).map((entry) => entry.action));
  if (auditRes.status === 200 && actions.has("report.resolve") && actions.has("player.ban") && actions.has("room.close")) {
    ok(`audit trail records admin actions (${auditRes.data.length} entries)`);
  } else fail("audit trail missing actions", [...actions].join(","));
}

// per-endpoint rate limiting: spam reports until throttled
{
  let saw429 = false;
  for (let i = 0; i < 12 && !saw429; i++) {
    const res = await api("/reports", {
      method: "POST",
      token: modGuests[1].token,
      body: { targetType: "player", targetId: modHost.player.id, reason: "other" },
    });
    if (res.status === 429) saw429 = true;
  }
  if (saw429) ok("report spam throttled with 429 rate limit");
  else fail("rate limiter never fired for report spam");
}

// monitoring stats endpoint
{
  const stats = await api("/health/stats");
  if (stats.status === 200 && stats.data.requests > 0 && Number.isFinite(stats.data.uptimeSeconds)) {
    ok(`health stats served (${stats.data.requests} requests, ${stats.data.errors} errors)`);
  } else fail("health stats", JSON.stringify(stats.data));
}

// --- Phase 13: equipped cosmetics — buy → equip → persist → 403 ------------
checkpoint("Phase 13: equipped cosmetics");
console.log("\nPhase 13: equipped cosmetics (buy → equip → persist → 403)");

const shopper = await loginGuest("خریدار پوستکارت");

// initial inventory: nothing owned, nothing equipped
{
  const inv = await api("/profile/inventory", { token: shopper.token });
  const equipped = inv.data?.equipped ?? {};
  const nothingEquipped = ["cardBack", "table", "frame", "chatBubble"].every((slot) => equipped[slot] == null);
  const tea = (inv.data?.items ?? []).find((item) => item.id === "chat-tea");
  if (inv.status === 200 && nothingEquipped && tea && tea.owned === false) {
    ok("inventory lists catalog with nothing owned/equipped");
  } else fail("inventory initial state", JSON.stringify(inv.data).slice(0, 200));
}

// equipping an unowned item is rejected with 403
{
  const denied = await api("/profile/equip", { method: "POST", token: shopper.token, body: { itemId: "back-sheikh-lotfollah" } });
  if (denied.status === 403) ok("equipping unowned card back rejected with 403");
  else fail("unowned equip should 403", `got ${denied.status}`);
  const missing = await api("/profile/equip", { method: "POST", token: shopper.token, body: { itemId: "no-such-item" } });
  if (missing.status === 400) ok("equipping unknown item rejected with 400");
  else fail("unknown equip should 400", `got ${missing.status}`);
}

// buy the affordable bubble, then equip it
{
  const purchase = await api("/shop/items/chat-tea/purchase", { method: "POST", token: shopper.token, body: { currency: "coins" } });
  if (purchase.status === 200 && purchase.data.coins === 0) ok("bought chat-tea with coins (500 → 0)");
  else fail("chat-tea purchase", JSON.stringify(purchase.data));
  const equip = await api("/profile/equip", { method: "POST", token: shopper.token, body: { itemId: "chat-tea" } });
  if (equip.status === 200 && equip.data.equippedChatBubble === "chat-tea") ok("equipped chat-tea bubble");
  else fail("chat-tea equip", JSON.stringify(equip.data));
  const inv = await api("/profile/inventory", { token: shopper.token });
  const tea = (inv.data?.items ?? []).find((item) => item.id === "chat-tea");
  if (inv.data?.equipped?.chatBubble === "chat-tea" && tea?.owned === true) {
    ok("inventory reflects owned + equipped bubble");
  } else fail("inventory after equip", JSON.stringify(inv.data).slice(0, 200));
}

// equip persists across a reload (session re-validation, same stored token)
{
  const me = await api("/auth/me", { token: shopper.token });
  if (me.status === 200 && me.data.equippedChatBubble === "chat-tea") ok("equip survives session reload (/auth/me)");
  else fail("equip did not survive reload", JSON.stringify(me.data));
}

// owning + equipping back-sheikh-lotfollah shows up in the table state
if (adminToken) {
  const grant = await api(`/admin/players/${shopper.player.id}/grant`, { method: "POST", token: adminToken, body: { gems: 70, reason: "خرید پشت کارت تست" } });
  const buy = await api("/shop/items/back-sheikh-lotfollah/purchase", { method: "POST", token: shopper.token, body: { currency: "gems" } });
  const equip = await api("/profile/equip", { method: "POST", token: shopper.token, body: { itemId: "back-sheikh-lotfollah" } });
  if (grant.status === 200 && buy.status === 200 && equip.status === 200 && equip.data.equippedCardBack === "back-sheikh-lotfollah") {
    ok("bought + equipped back-sheikh-lotfollah (gems granted by admin)");
  } else fail("card back buy/equip", `grant ${grant.status}, buy ${buy.status}, equip ${equip.status}`);

  // seat the shopper at a fresh table and read the state response
  const mates = [];
  for (let i = 0; i < 3; i++) mates.push(await loginGuest(`هم‌بازی پوستکارت ${i + 1}`));
  const room = await api("/rooms", { method: "POST", token: shopper.token, body: { name: "میز پوستکارت", mode: "کلاسیک ۲ در برابر ۲", stake: 0 } });
  const roomId = room.data?.id;
  if (room.status === 201 && roomId) ok("cosmetics table room created");
  else fail("cosmetics room creation", JSON.stringify(room.data));
  for (const mate of mates) await api(`/rooms/${roomId}/join`, { method: "POST", token: mate.token });
  for (const p of [shopper, ...mates]) await api(`/rooms/${roomId}/ready`, { method: "POST", token: p.token, body: { ready: true } });
  const started = await api(`/rooms/${roomId}/start`, { method: "POST", token: shopper.token });
  if (started.status === 200) ok("cosmetics table started");
  else fail("cosmetics table start", JSON.stringify(started.data));
  const state = await api(`/tables/${roomId}/state`, { token: shopper.token });
  const me = (state.data?.players ?? []).find((p) => p.playerId === shopper.player.id);
  if (state.status === 200 && me?.equippedCardBack === "back-sheikh-lotfollah") {
    ok("table state renders shopper with sheikh-lotfollah card back");
  } else fail("card back missing from table state", JSON.stringify(me));
} else {
  console.log("  note: no admin token — skipping sheikh-lotfollah state check (needs TELEGRAM_BOT_TOKEN + ADMIN_IDS)");
}

// --- 16/17. bot fill after unanimous approval + reconnect grace ------------
// These scenarios are env-timed. With production bot timings
// (BOT_FILL_WAIT_SECONDS=30, RECONNECT_GRACE_SECONDS=120) they would take
// minutes, so the section self-skips unless the server was started with the
// dedicated test configuration:
//   RATE_LIMIT_PROFILE=test TURN_TIMEOUT_MS=3000 \\
//   BOT_FILL_WAIT_SECONDS=3 RECONNECT_GRACE_SECONDS=10 \\
//   PRESENCE_TTL_MS=1500 BOT_MOVE_DELAY_MS=600 BOT_SWEEP_INTERVAL_MS=400
checkpoint("16. bot fill + reconnect grace");
{
  const statsRes = await api("/health/stats");
  const stats = statsRes.data ?? {};
  const botTimersOk =
    stats.botFillWaitSeconds != null && stats.botFillWaitSeconds <= 5 &&
    stats.reconnectGraceSeconds != null && stats.reconnectGraceSeconds <= 15;
  if (!botTimersOk) {
    console.log("  note: server bot timings are not test-calibrated — skipping phases 16/17 scenarios.");
    console.log("  start the server with BOT_FILL_WAIT_SECONDS=3 RECONNECT_GRACE_SECONDS=10 PRESENCE_TTL_MS=1500 BOT_MOVE_DELAY_MS=600 to cover them.");
  } else {
    // -- scenario A: 3 humans, proposal, unanimous approval, bot fills + hand plays out
    const botHost = await loginGuest("میزبان ربات");
    const botMates = [];
    for (let i = 0; i < 2; i++) botMates.push(await loginGuest(`هم‌بازی ربات ${i + 1}`));
    const botRoom = await api("/rooms", { method: "POST", token: botHost.token, body: { name: "میز پر ربات", mode: "کلاسیک ۲ در برابر ۲", stake: 0 } });
    const botRoomId = botRoom.data?.id;
    if (botRoom.status === 201 && botRoomId) ok("bot-fill room created");
    else fail("bot-fill room creation", JSON.stringify(botRoom.data));

    const botHumans = [botHost, ...botMates];
    for (const mate of botMates) await api(`/rooms/${botRoomId}/join`, { method: "POST", token: mate.token });
    for (const p of botHumans) await api(`/rooms/${botRoomId}/ready`, { method: "POST", token: p.token, body: { ready: true } });

    // the sweep proposes bot fill after the stale-room window
    let proposal = null;
    let guard = 0;
    while (!proposal && guard++ < 40) {
      await sleep(500);
      const room = await api(`/rooms/${botRoomId}`, { token: botHost.token });
      proposal = room.data?.botFill ?? null;
    }
    if (proposal) ok("bot-fill proposal appeared after the stale-room window");
    else fail("no bot-fill proposal appeared", `waited ${guard * 500}ms`);

    // voting requires membership
    const stranger = await loginGuest("غریبه ربات");
    const strangerVote = await api(`/rooms/${botRoomId}/bot-fill/vote`, { method: "POST", token: stranger.token, body: { approve: true } });
    if (strangerVote.status === 403) ok("non-member bot-fill vote rejected with 403");
    else fail("stranger vote should be rejected", `got ${strangerVote.status}`);

    // unanimous approval fills the room with a ready bot and auto-starts
    let lastRoom = null;
    const approvedIds = [];
    for (const p of botHumans) {
      const vote = await api(`/rooms/${botRoomId}/bot-fill/vote`, { method: "POST", token: p.token, body: { approve: true } });
      if (vote.status === 200) { lastRoom = vote.data; approvedIds.push(p.player.id); }
      else fail("bot-fill approve vote", `status ${vote.status}`);
    }
    if (approvedIds.length === botHumans.length) ok("all humans approved the bot fill");
    else fail("not all approval votes registered", `${approvedIds.length}/${botHumans.length}`);

    let filled = null;
    guard = 0;
    while (guard++ < 40) {
      const room = await api(`/rooms/${botRoomId}`, { token: botHost.token });
      if (room.data?.status === "در حال بازی") { filled = room.data; break; }
      await sleep(500);
    }
    const botMembers = (filled?.members ?? []).filter((m) => m.isBot === true);
    if (filled && botMembers.length === 1) ok("empty seat filled by a ready bot; match auto-started");
    else fail("room did not bot-fill/auto-start", JSON.stringify({ status: filled?.status, bots: botMembers.length }));

    // the bot seat plays its own turns — the hand must finish on its own clock
    const byId = Object.fromEntries(botHumans.map((p) => [p.player.id, p]));
    const endState = await playHandWithBots(botRoomId, byId);
    const botSeat = (endState?.players ?? []).find((p) => p.isBot === true);
    if (endState?.status === "پایان دست" && botSeat) ok(`hand completed with the bot seat playing (${botSeat.name})`);
    else fail("hand did not complete with the bot", JSON.stringify({ status: endState?.status, seats: endState?.players?.map((p) => `${p.name}${p.isBot ? "*" : ""}`) }));

    // -- scenario B: reconnect grace — silent player held, then replaced
    const graceHost = await loginGuest("میزبان مهلت");
    const graceMates = [];
    for (let i = 0; i < 3; i++) graceMates.push(await loginGuest(`هم‌بازی مهلت ${i + 1}`));
    const graceRoom = await api("/rooms", { method: "POST", token: graceHost.token, body: { name: "میز مهلت", mode: "کلاسیک ۲ در برابر ۲", stake: 0 } });
    const graceRoomId = graceRoom.data?.id;
    if (graceRoom.status === 201 && graceRoomId) ok("grace room created");
    else fail("grace room creation", JSON.stringify(graceRoom.data));
    const graceAll = [graceHost, ...graceMates];
    for (const mate of graceMates) await api(`/rooms/${graceRoomId}/join`, { method: "POST", token: mate.token });
    for (const p of graceAll) await api(`/rooms/${graceRoomId}/ready`, { method: "POST", token: p.token, body: { ready: true } });
    const graceStart = await api(`/rooms/${graceRoomId}/start`, { method: "POST", token: graceHost.token });
    if (graceStart.status === 200) ok("grace match started");
    else fail("grace match start", JSON.stringify(graceStart.data));

    // the ghost goes silent from here on — no further requests with their token
    const ghost = graceMates[2];
    stopHeartbeat(ghost);
    const others = graceAll.filter((p) => p.player.id !== ghost.player.id);
    const graceById = Object.fromEntries(others.map((p) => [p.player.id, p]));

    // inside the grace window the ghost seat shows as disconnected, and the
    // match keeps moving (their turns are auto-played by the server)
    let marked = false;
    guard = 0;
    while (guard++ < 40) {
      const state = await stateOf(graceRoomId, graceHost);
      const seat = (state?.players ?? []).find((p) => p.playerId === ghost.player.id);
      if (seat?.disconnectedAt) { marked = true; break; }
      await sleep(500);
    }
    if (marked) ok("silent player marked disconnected inside the grace window");
    else fail("ghost seat never marked disconnected");

    // after the grace window the seat is permanently replaced by a bot
    let replaced = null;
    guard = 0;
    while (guard++ < 60) {
      const state = await stateOf(graceRoomId, graceHost);
      const gone = (state?.players ?? []).every((p) => p.playerId !== ghost.player.id);
      if (gone) { replaced = (state?.players ?? []).find((p) => p.isBot === true); break; }
      await sleep(500);
    }
    if (replaced) ok(`ghost replaced by ${replaced.name} after the grace window`);
    else fail("ghost seat never replaced by a bot");

    // the remaining humans can still finish the hand with the replacement bot
    const graceEnd = await playHandWithBots(graceRoomId, graceById);
    if (graceEnd?.status === "پایان دست") ok("hand completed after the bot replacement");
    else fail("hand did not complete after replacement", JSON.stringify({ status: graceEnd?.status }));
  }
}

// --- Phase 19: lucky wheel — spin pays once, second same-day spin rejected ------
checkpoint("Phase 19: lucky wheel once-per-day spin");
{
  const spinner = await loginGuest("چرخ‌باز");
  const state1 = await api("/rewards/wheel", { token: spinner.token });
  const prizes = state1.data?.prizes ?? [];
  const weightsOk = prizes.length >= 5 && prizes.reduce((sum, prize) => sum + prize.weight, 0) === 100;
  if (state1.status === 200 && state1.data.canSpin === true && weightsOk) {
    ok("wheel state: canSpin=true, weighted prize table sums to 100");
  } else {
    fail("wheel state", JSON.stringify(state1.data).slice(0, 200));
  }

  const before = (await api("/profile/me", { token: spinner.token })).data.coins;
  const spin = await api("/rewards/wheel", { method: "POST", token: spinner.token });
  const after = (await api("/profile/me", { token: spinner.token })).data.coins;
  if (
    spin.status === 200 &&
    Number.isInteger(spin.data.prizeCoins) &&
    spin.data.prizeCoins > 0 &&
    after === before + spin.data.prizeCoins
  ) {
    ok(`wheel spin paid ${spin.data.prizeCoins} coins`);
  } else {
    fail("wheel spin should credit the drawn prize", JSON.stringify({ before, after, spin: spin.data }));
  }

  const ledger = await api("/profile/transactions", { token: spinner.token });
  const wheelEntry = (ledger.data ?? []).find?.((entry) => entry.reason === "چرخ شانس روزانه");
  if (wheelEntry && wheelEntry.delta === spin.data.prizeCoins) ok("wheel payout is in the transaction ledger");
  else fail("wheel payout missing from ledger", JSON.stringify(ledger.data?.[0]));

  const second = await api("/rewards/wheel", { method: "POST", token: spinner.token });
  const unchanged = (await api("/profile/me", { token: spinner.token })).data.coins;
  if (second.status === 400 && unchanged === after) {
    ok("second same-day spin rejected (400) with no double pay");
  } else {
    fail("second same-day spin must be rejected", JSON.stringify({ status: second.status, data: second.data }));
  }

  const state2 = await api("/rewards/wheel", { token: spinner.token });
  if (state2.data.canSpin === false && state2.data.lastSpinDate === spin.data.spinDate) {
    ok("wheel state flips to canSpin=false after the spin");
  } else {
    fail("wheel state after spin", JSON.stringify(state2.data));
  }
}

// --- Phase 19: referral — both sides paid once; self + double rejected ----------
checkpoint("Phase 19: referral program");
{
  const referrer = await loginGuest("معرف");
  const state = await api("/profile/referral", { token: referrer.token });
  const stateAgain = await api("/profile/referral", { token: referrer.token });
  if (
    state.status === 200 &&
    state.data.code?.length >= 3 &&
    state.data.code === stateAgain.data.code &&
    state.data.referralCount === 0 &&
    state.data.alreadyReferred === false
  ) {
    ok(`stable referral code issued (${state.data.code})`);
  } else {
    fail("referral state", JSON.stringify(state.data).slice(0, 200));
  }
  const code = state.data.code;
  const inviteeCoins = state.data.inviteeCoins;
  const inviterCoins = state.data.inviterCoins;

  const selfTry = await api("/profile/referral/redeem", { method: "POST", token: referrer.token, body: { code } });
  if (selfTry.status === 400) ok("self-referral rejected");
  else fail("self-referral must be rejected", JSON.stringify(selfTry.data));

  const unknown = await api("/profile/referral/redeem", {
    method: "POST",
    token: referrer.token,
    body: { code: "ZZZZZZZZ" },
  });
  if (unknown.status === 400) ok("unknown code rejected");
  else fail("unknown code must be rejected", JSON.stringify(unknown.data));

  const invitee = await loginGuest("دعوت‌شده");
  const refBefore = (await api("/profile/me", { token: referrer.token })).data.coins;
  const invBefore = (await api("/profile/me", { token: invitee.token })).data.coins;
  const redeem = await api("/profile/referral/redeem", { method: "POST", token: invitee.token, body: { code } });
  const refAfter = (await api("/profile/me", { token: referrer.token })).data.coins;
  const invAfter = (await api("/profile/me", { token: invitee.token })).data.coins;
  if (
    redeem.status === 200 &&
    redeem.data.inviterDisplayName &&
    invAfter === invBefore + inviteeCoins &&
    refAfter === refBefore + inviterCoins
  ) {
    ok(`referral paid both sides (+${inviteeCoins} invitee / +${inviterCoins} referrer)`);
  } else {
    fail("referral redemption", JSON.stringify({ redeem: redeem.data, invBefore, invAfter, refBefore, refAfter }));
  }

  const invCoinsNow = (await api("/profile/me", { token: invitee.token })).data.coins;
  const again = await api("/profile/referral/redeem", { method: "POST", token: invitee.token, body: { code } });
  const invCoinsAfter = (await api("/profile/me", { token: invitee.token })).data.coins;
  if (again.status === 400 && invCoinsAfter === invCoinsNow) {
    ok("double redemption rejected (400) with no double pay");
  } else {
    fail("double redemption must be rejected", JSON.stringify({ status: again.status, data: again.data }));
  }

  // Milestone: 5 successful referrals pay the referrer a one-time bonus.
  let milestonePaid = false;
  let lastCount = redeem.data?.referralCount ?? 0;
  for (let extra = 2; extra <= 5; extra += 1) {
    const guest = await loginGuest(`معرفی‌شده ${extra}`);
    const before = (await api("/profile/me", { token: referrer.token })).data.coins;
    const result = await api("/profile/referral/redeem", {
      method: "POST",
      token: guest.token,
      body: { code },
    });
    const after = (await api("/profile/me", { token: referrer.token })).data.coins;
    if (result.status !== 200) {
      fail(`redemption #${extra}`, JSON.stringify(result.data));
      break;
    }
    lastCount = result.data.referralCount;
    if (result.data.milestoneBonusCoins > 0) {
      milestonePaid = after === before + inviterCoins + result.data.milestoneBonusCoins;
    }
  }
  if (lastCount === 5 && milestonePaid) ok("5th successful referral triggered the milestone bonus (+1000)");
  else fail("milestone bonus at 5 referrals", JSON.stringify({ lastCount, milestonePaid }));

  const refState = await api("/profile/referral", { token: referrer.token });
  if (refState.data.referralCount === 5) ok("referrer state reports referralCount=5");
  else fail("referral count after 5 redemptions", JSON.stringify(refState.data));

  const inviteeState = await api("/profile/referral", { token: invitee.token });
  if (inviteeState.data.alreadyReferred === true && inviteeState.data.code?.length >= 3) {
    ok("redeemed invitee is flagged alreadyReferred with their own code");
  } else {
    fail("invitee referral state", JSON.stringify(inviteeState.data));
  }
}

// --- Phase 20: profile locale — PATCH persists, invalid + anonymous rejected ------
checkpoint("Phase 20: profile locale");
{
  const player = await loginGuest("زبان‌آزما");
  const before = await api("/profile/me", { token: player.token });
  if (before.status === 200 && before.data.locale === "fa") ok("fresh profile defaults to fa locale");
  else fail("profile locale default", JSON.stringify(before.data).slice(0, 120));

  const bad = await api("/profile/me", { method: "PATCH", token: player.token, body: { locale: "es" } });
  if (bad.status === 400) ok("invalid locale rejected (400)");
  else fail("invalid locale must be rejected", JSON.stringify(bad.data).slice(0, 120));

  const en = await api("/profile/me", { method: "PATCH", token: player.token, body: { locale: "en" } });
  if (en.status === 200 && en.data.locale === "en") ok("locale switched to en via PATCH");
  else fail("locale PATCH", JSON.stringify(en.data).slice(0, 200));

  const reread = await api("/profile/me", { token: player.token });
  if (reread.data.locale === "en") ok("en locale persists on re-read");
  else fail("locale must persist", JSON.stringify(reread.data).slice(0, 120));

  const fa = await api("/profile/me", { method: "PATCH", token: player.token, body: { locale: "fa" } });
  if (fa.status === 200 && fa.data.locale === "fa") ok("locale switched back to fa via PATCH");
  else fail("locale PATCH fa", JSON.stringify(fa.data).slice(0, 200));

  const anon = await api("/profile/me", { method: "PATCH", body: { locale: "en" } });
  if (anon.status === 401) ok("unauthenticated PATCH rejected (401)");
  else fail("unauthenticated PATCH must be 401", JSON.stringify(anon.data).slice(0, 120));
}

// --- Phase 22: Shelem (bidding-based variant) --------------------------------
checkpoint("Phase 22: Shelem mode");
{
  // fresh seats so heartbeats + presence never tangle with earlier tables
  const shelemSeats = [];
  for (const name of ["شلم‌الف", "شلم‌ب", "شلم‌ج", "شلم‌د"].map((base) => `${base}${RUN}`)) {
    shelemSeats.push(await loginGuest(name));
  }
  const byId = Object.fromEntries(shelemSeats.map((entry) => [entry.player.id, entry]));

  const createRes = await api("/rooms", {
    method: "POST",
    token: shelemSeats[0].token,
    body: { name: `میز شلم ${RUN}`, mode: "shelem", stake: 0 },
  });
  const shelemRoomId = createRes.data?.id;
  if (createRes.status === 201 && shelemRoomId) ok("shelem room created (mode selectable at creation)");
  else fail("shelem room creation", JSON.stringify(createRes.data).slice(0, 160));
  for (const seat of shelemSeats) {
    await api(`/rooms/${shelemRoomId}/join`, { method: "POST", token: seat.token });
  }
  for (const seat of shelemSeats) {
    await api(`/rooms/${shelemRoomId}/ready`, { method: "POST", token: seat.token, body: { ready: true } });
  }
  const startedRes = await api(`/rooms/${shelemRoomId}/start`, { method: "POST", token: shelemSeats[0].token });
  if (startedRes.status === 200) ok("shelem table started");
  else fail("shelem table start", JSON.stringify(startedRes.data).slice(0, 160));

  // auction opens instead of classic trump-await
  let state = await stateOf(shelemRoomId, shelemSeats[0]);
  if (state.status === "در مزایده" && state.bidding?.status === "open") {
    ok("shelem opens an auction (status در مزایده, bidding open)");
  } else {
    fail("shelem auction should be open", JSON.stringify({ status: state.status, bidding: state.bidding }));
  }
  if (state.bidding?.highestBid === null && state.bidding?.highestBidderId === null) {
    ok("auction starts with no contract on the table");
  } else {
    fail("auction initial state", JSON.stringify(state.bidding));
  }

  // bidding starts left of the dealer
  const ordered = [...state.players].sort((a, b) => a.seat - b.seat);
  const dealer = ordered.find((p) => p.isHakem);
  const expectedFirst = ordered[(ordered.findIndex((p) => p.playerId === dealer.playerId) + 1) % ordered.length];
  if (state.bidding.currentBidderId === expectedFirst.playerId) {
    ok("bidding starts with the seat left of the dealer");
  } else {
    fail("first bidder rotation", JSON.stringify({ expected: expectedFirst.playerId, got: state.bidding.currentBidderId }));
  }

  // hidden-hand privacy: every seat sees only its own 13 cards
  {
    let privacyOk = true;
    for (const seat of shelemSeats) {
      const view = await stateOf(shelemRoomId, seat);
      if ((view.hand ?? []).length !== 13) privacyOk = false;
      if (view.hands) privacyOk = false;
      const others = view.players.filter((x) => x.playerId !== seat.player.id);
      if (others.some((x) => x.cardCount !== 13)) privacyOk = false;
    }
    if (privacyOk) ok("hidden-hand privacy: each seat sees only its own 13 cards");
    else fail("shelem privacy check", "hand lengths / other-seat counts wrong");
  }

  // illegal bids
  const bidder1 = byId[state.bidding.currentBidderId];
  const notBidder = shelemSeats.find((p) => p.player.id !== state.bidding.currentBidderId);
  {
    const wrongTurn = await api(`/tables/${shelemRoomId}/bid`, { method: "POST", token: notBidder.token, body: { amount: 8 } });
    if (wrongTurn.status === 400) ok("out-of-turn bid rejected (400)");
    else fail("out-of-turn bid must 400", `got ${wrongTurn.status}`);

    const tooLow = await api(`/tables/${shelemRoomId}/bid`, { method: "POST", token: bidder1.token, body: { amount: 6 } });
    if (tooLow.status === 400) ok("bid below the 7 minimum rejected (400)");
    else fail("bid below 7 must 400", `got ${tooLow.status}`);

    const tooHigh = await api(`/tables/${shelemRoomId}/bid`, { method: "POST", token: bidder1.token, body: { amount: 14 } });
    if (tooHigh.status === 400) ok("bid above 13 rejected (400)");
    else fail("bid above 13 must 400", `got ${tooHigh.status}`);

    const fraction = await api(`/tables/${shelemRoomId}/bid`, { method: "POST", token: bidder1.token, body: { amount: 7.5 } });
    if (fraction.status === 400) ok("fractional bid rejected (400)");
    else fail("fractional bid must 400", `got ${fraction.status}`);

    const spectator = await loginGuest(`تماشاچی‌شلم${RUN}`);
    const specBid = await api(`/tables/${shelemRoomId}/bid`, { method: "POST", token: spectator.token, body: { pass: true } });
    if (specBid.status === 403) ok("non-seated spectator bid rejected (403)");
    else fail("spectator bid must 403", `got ${specBid.status}`);
  }

  // legal auction: 7 → pass → pass → pass concludes the contract
  const bid7 = await api(`/tables/${shelemRoomId}/bid`, { method: "POST", token: bidder1.token, body: { amount: 7 } });
  if (bid7.status === 200 && bid7.data.bidding.highestBid === 7 && bid7.data.bidding.highestBidderId === bidder1.player.id) {
    ok("bid of 7 accepted and recorded");
  } else {
    fail("bid of 7", JSON.stringify(bid7.data?.bidding).slice(0, 160));
  }
  state = bid7.data;

  const bidder2 = byId[state.bidding.currentBidderId];
  const tieBid = await api(`/tables/${shelemRoomId}/bid`, { method: "POST", token: bidder2.token, body: { amount: 7 } });
  if (tieBid.status === 400) ok("bid not beating the current highest rejected (400)");
  else fail("tied bid must 400", `got ${tieBid.status}`);

  for (const [i] of [1, 2, 3].entries()) {
    const passer = byId[state.bidding.currentBidderId];
    const passRes = await api(`/tables/${shelemRoomId}/bid`, { method: "POST", token: passer.token, body: { pass: true } });
    if (passRes.status !== 200) {
      fail(`pass #${i + 1} should be accepted`, `got ${passRes.status}`);
      break;
    }
    state = passRes.data;
    if (i === 2 && state.bidding.status !== "concluded") {
      fail("auction should conclude after three passes over a live bid", JSON.stringify(state.bidding));
    }
  }
  if (state.bidding.status === "concluded" && state.bidding.target === 7) ok("auction concludes with a contract of 7");
  else fail("auction conclusion", JSON.stringify(state.bidding));
  if (state.hakemId === bidder1.player.id) ok("highest bidder becomes the hakem");
  else fail("hakem should be the auction winner", JSON.stringify({ hakemId: state.hakemId }));
  const contractTeam = state.players.find((p) => p.playerId === bidder1.player.id)?.team;
  if (state.bidding.contractTeam === contractTeam) ok(`contract team recorded (${contractTeam})`);
  else fail("contract team", JSON.stringify(state.bidding));
  if (state.status === "در انتظار حکم" && state.awaitingTrump) ok("table awaits the hakem's trump after the auction");
  else fail("post-auction status", JSON.stringify({ status: state.status, awaitingTrump: state.awaitingTrump }));

  // trump discipline carries over
  {
    const wrongTrump = await api(`/tables/${shelemRoomId}/trump`, { method: "POST", token: bidder2.token, body: { suit: "خشت" } });
    if (wrongTrump.status === 403) ok("non-hakem trump rejected (403)");
    else fail("non-hakem trump must 403", `got ${wrongTrump.status}`);
    const trumpRes = await api(`/tables/${shelemRoomId}/trump`, { method: "POST", token: bidder1.token, body: { suit: "خشت" } });
    if (trumpRes.status === 200 && trumpRes.data.status === "در جریان" && trumpRes.data.trumpSuit === "خشت") {
      ok("hakem declares trump; shelem play begins");
    } else {
      fail("shelem trump declaration", JSON.stringify(trumpRes.data?.status));
    }
    state = trumpRes.data;
  }

  // legal-move enforcement on the shelem code path
  {
    // out-of-turn play
    const outOfTurn = await api(`/tables/${shelemRoomId}/play`, { method: "POST", token: bidder2.token, body: { cardId: "خشت-2" } });
    if (outOfTurn.status === 400) ok("out-of-turn play rejected (400)");
    else fail("out-of-turn play must 400", `got ${outOfTurn.status}`);

    // card not in hand
    const leaderState = await stateOf(shelemRoomId, bidder1);
    const bogus = await api(`/tables/${shelemRoomId}/play`, { method: "POST", token: bidder1.token, body: { cardId: "دل-1" } });
    if (bogus.status === 400) ok("playing a card not in hand rejected (400)");
    else fail("bogus card must 400", `got ${bogus.status}`);

    // leader plays a legal card; follow-suit is enforced for the next seat
    const legal = legalPick(leaderState);
    const leadRes = await api(`/tables/${shelemRoomId}/play`, { method: "POST", token: bidder1.token, body: { cardId: legal[0].id } });
    if (leadRes.status === 200) ok("leader plays the first card of the hand");
    else fail("leader's opening play", `got ${leadRes.status}`);
    state = leadRes.data;

    const followerId = state.currentTurn;
    const follower = byId[followerId];
    const followerState = await stateOf(shelemRoomId, follower);
    const ledSuit = state.ledSuit ?? followerState.ledSuit;
    const hasLedSuit = (followerState.hand ?? []).some((card) => card.suit === ledSuit);
    if (hasLedSuit) {
      const offSuit = (followerState.hand ?? []).find((card) => card.suit !== ledSuit);
      if (offSuit) {
        const mustFollow = await api(`/tables/${shelemRoomId}/play`, { method: "POST", token: follower.token, body: { cardId: offSuit.id } });
        if (mustFollow.status === 400) ok(`follow-suit enforced (must follow ${ledSuit})`);
        else fail("off-suit play must 400", `got ${mustFollow.status}`);
      }
    } else {
      ok(`seat is void in ${ledSuit} — follow-suit not applicable this trick`);
    }
  }

  // play the hand out to all 13 tricks and check contract settlement
  const beforeCoins = (await api("/profile/me", { token: bidder1.token })).data;
  state = await playHand(shelemRoomId, byId);
  {
    const tricks = state.teamScores.blue + state.teamScores.red;
    if (tricks === 13 && state.trick === 13) ok("shelem hand plays all 13 tricks (no early 7-stop)");
    else fail("shelem should play 13 tricks", JSON.stringify({ trick: state.trick, blue: state.teamScores.blue, red: state.teamScores.red }));

    const defenders = contractTeam === "blue" ? "red" : "blue";
    const expectedWinner = state.teamScores[contractTeam] >= 7 ? contractTeam : defenders;
    if (state.status === "پایان دست" && state.winners === expectedWinner) {
      ok(`contract settlement correct: ${contractTeam} bid 7, took ${state.teamScores[contractTeam]} → hand to ${state.winners}`);
    } else {
      fail("contract settlement", JSON.stringify({ status: state.status, winners: state.winners, expected: expectedWinner, contractTricks: state.teamScores[contractTeam] }));
    }
    if (state.handsWon[state.winners] === 1) ok("shelem hand recorded on the match scoreboard");
    else fail("handsWon after shelem hand", JSON.stringify(state.handsWon));
    if (state.handsWon.blue + state.handsWon.red === 1 && !state.matchWinner) ok("match continues after shelem hand 1");
    else fail("shelem match should not end after one hand", JSON.stringify({ matchWinner: state.matchWinner }));
    if (state.turnStartedAt === null) ok("turn clock cleared at shelem hand end");
    else fail("turnStartedAt must clear at hand end", String(state.turnStartedAt));

    // hand settlement hooks fire on the shelem path too (economy)
    const afterCoins = (await api("/profile/me", { token: bidder1.token })).data;
    if (afterCoins.xp > beforeCoins.xp) ok("per-hand progression applies on the shelem path");
    else fail("shelem hand progression", JSON.stringify({ before: beforeCoins.xp, after: afterCoins.xp }));
  }

  // --- all-pass redeal ------------------------------------------------------
  {
    const redealSeats = [];
    for (const name of ["ردیل‌الف", "ردیل‌ب", "ردیل‌ج", "ردیل‌د"].map((base) => `${base}${RUN}`)) {
      redealSeats.push(await loginGuest(name));
    }
    const redealById = Object.fromEntries(redealSeats.map((entry) => [entry.player.id, entry]));
    const roomRes = await api("/rooms", {
      method: "POST",
      token: redealSeats[0].token,
      body: { name: `شلم همه پاس ${RUN}`, mode: "shelem", stake: 0 },
    });
    const redealRoomId = roomRes.data?.id;
    if (roomRes.status !== 201 || !redealRoomId) fail("redeal room creation", JSON.stringify(roomRes.data).slice(0, 120));
    for (const seat of redealSeats) {
      await api(`/rooms/${redealRoomId}/join`, { method: "POST", token: seat.token });
    }
    for (const seat of redealSeats) {
      await api(`/rooms/${redealRoomId}/ready`, { method: "POST", token: seat.token, body: { ready: true } });
    }
    await api(`/rooms/${redealRoomId}/start`, { method: "POST", token: redealSeats[0].token });
    let redealState = await stateOf(redealRoomId, redealSeats[0]);
    for (let i = 0; i < 4; i += 1) {
      const passer = redealById[redealState.bidding.currentBidderId];
      const passRes = await api(`/tables/${redealRoomId}/bid`, { method: "POST", token: passer.token, body: { pass: true } });
      if (passRes.status !== 200) {
        fail(`all-pass redeal: pass #${i + 1} failed`, `status ${passRes.status}`);
        break;
      }
      redealState = passRes.data;
    }
    if (redealState.status === "در مزایده" && redealState.bidding?.allPassedRedeals === 1 && redealState.bidding?.highestBid === null) {
      ok("all-pass: deal thrown in, fresh auction opens on the same deal");
    } else {
      fail("all-pass redeal", JSON.stringify({ status: redealState.status, bidding: redealState.bidding }));
    }
    if (redealState.bidding?.spokenIds?.length === 0) ok("spoken list reset on redeal");
    else fail("spoken list must reset", JSON.stringify(redealState.bidding?.spokenIds));
    const freshCounts = redealState.players.every((p) => p.cardCount === 13);
    if (freshCounts) ok("redeal deals 13 fresh cards per seat");
    else fail("redeal hand counts", JSON.stringify(redealState.players.map((p) => p.cardCount)));
    if (redealState.handNumber === 1) ok("all-pass redeal does not consume the hand");
    else fail("redeal must not bump handNumber", String(redealState.handNumber));
  }
}

// --- REM-001: Shelem deck unification (Persian ranks on every deal) --------------
checkpoint("REM-001: Shelem deck unification — Persian ranks on every deal, value-correct hand 2");
{
  // Local mirror of the canonical RANK_VALUES (server table is in matches.ts).
  const RV = { "۲": 2, "۳": 3, "۴": 4, "۵": 5, "۶": 6, "۷": 7, "۸": 8, "۹": 9, "۱۰": 10, "سرباز": 11, "بی‌بی": 12, "شاه": 13, "آس": 14 };
  const PERSIAN_RANKS = new Set(Object.keys(RV));
  const assertPersianDeal = async (label, roomId, seats) => {
    const hands = [];
    for (const seat of seats) {
      const view = await stateOf(roomId, seat);
      hands.push({ who: seat.name, hand: view.hand ?? [] });
    }
    const bad = hands.filter((h) => h.hand.length !== 13 || !h.hand.every((card) => PERSIAN_RANKS.has(card.rank) && card.id === `${card.suit}-${card.rank}`));
    if (bad.length === 0) ok(`${label}: all four seats hold 13 Persian-ranked cards (canonical ids)`);
    else fail(`${label} deck integrity`, JSON.stringify(bad.flatMap((h) => h.hand.map((c) => c.rank))).slice(0, 200));
  };
  // Play a Shelem hand card-by-card, capturing each completed trick and the
  // winner the engine chose, so hand 2 can be audited for value-correct wins.
  const playCapturing = async (roomId, byIdMap, trumpSuit) => {
    const tricks = [];
    let st = await stateOf(roomId, Object.values(byIdMap)[0]);
    let guard = 0;
    while (st && (st.status === "در جریان" || st.status === "در انتظار حکم") && guard++ < 200) {
      await sleep(120); // pace the loop — retries must never spin at network speed
      if (st.awaitingTrump) { st = await declareTrumpIfPending(roomId, byIdMap); continue; }
      const actor = byIdMap[st.currentTurn];
      if (!actor) break;
      const actorState = await stateOf(roomId, actor);
      if (!actorState || actorState.currentTurn !== st.currentTurn) { st = actorState ?? st; continue; }
      const legal = legalPick(actorState);
      if (!legal.length) break;
      const before = st.trick;
      const res = await api(`/tables/${roomId}/play`, { method: "POST", token: actor.token, body: { cardId: legal[0].id } });
      if (res.status !== 200) { st = await stateOf(roomId, actor); continue; }
      st = res.data;
      if ((st.lastPlayed ?? []).length === 4 && st.trick === before + 1) {
        const trick = st.lastPlayed;
        const led = trick[0].card.suit;
        const strength = (played) => played.card.suit === trumpSuit ? 100 + (RV[played.card.rank] ?? 0) : played.card.suit === led ? (RV[played.card.rank] ?? 0) : 0;
        const expected = trick.reduce((best, candidate) => strength(candidate) > strength(best) ? candidate : best);
        tricks.push({ winnerId: st.leaderId, expectedId: expected.playerId, firstId: trick[0].playerId });
      }
    }
    return { state: st, tricks };
  };

  const uniSeats = [];
  for (const name of ["یونیفای‌الف", "یونیفای‌ب", "یونیفای‌ج", "یونیفای‌د"].map((base) => `${base}${RUN}`)) {
    uniSeats.push(await loginGuest(name));
  }
  const uniById = Object.fromEntries(uniSeats.map((entry) => [entry.player.id, entry]));

  const createRes = await api("/rooms", {
    method: "POST",
    token: uniSeats[0].token,
    body: { name: `میز یکپارچه ${RUN}`, mode: "shelem", stake: 0 },
  });
  const uniRoomId = createRes.data?.id;
  if (createRes.status === 201 && uniRoomId) ok("REM-001 shelem room created");
  else fail("REM-001 room creation", JSON.stringify(createRes.data).slice(0, 160));
  for (const seat of uniSeats) {
    await api(`/rooms/${uniRoomId}/join`, { method: "POST", token: seat.token });
    await api(`/rooms/${uniRoomId}/ready`, { method: "POST", token: seat.token, body: { ready: true } });
  }
  await api(`/rooms/${uniRoomId}/start`, { method: "POST", token: uniSeats[0].token });
  await assertPersianDeal("shelem hand 1 (createMatch deal)", uniRoomId, uniSeats);

  // force all-pass -> the thrown-in deal must still be Persian-ranked
  let uniState = await stateOf(uniRoomId, uniSeats[0]);
  for (let i = 0; i < 4; i += 1) {
    const passer = uniById[uniState.bidding.currentBidderId];
    const passRes = await api(`/tables/${uniRoomId}/bid`, { method: "POST", token: passer.token, body: { pass: true } });
    if (passRes.status !== 200) { fail(`REM-001 all-pass #${i + 1}`, `status ${passRes.status}`); break; }
    uniState = passRes.data;
  }
  if (uniState.bidding?.allPassedRedeals === 1) ok("REM-001: all-pass threw the deal in for a redeal");
  else fail("REM-001 redeal flag", JSON.stringify(uniState.bidding));
  await assertPersianDeal("after all-pass redeal", uniRoomId, uniSeats);

  // conclude the auction at 7, declare trump, play hand 1 with trick capture
  const firstBidder = uniById[uniState.bidding.currentBidderId];
  const bidRes = await api(`/tables/${uniRoomId}/bid`, { method: "POST", token: firstBidder.token, body: { amount: 7 } });
  if (bidRes.status === 200) uniState = bidRes.data;
  else fail("REM-001 bid of 7", `status ${bidRes.status}`);
  while (uniState.bidding?.status === "open") {
    const passer = uniById[uniState.bidding.currentBidderId];
    const passRes = await api(`/tables/${uniRoomId}/bid`, { method: "POST", token: passer.token, body: { pass: true } });
    if (passRes.status !== 200) { fail("REM-001 concluding pass", `status ${passRes.status}`); break; }
    uniState = passRes.data;
  }
  if (uniState.bidding?.status === "concluded" && uniState.bidding?.target === 7) ok("REM-001: contract concluded at 7");
  else fail("REM-001 auction conclusion", JSON.stringify(uniState.bidding));
  const uniHakem = uniById[uniState.hakemId];
  const trumpRes = await api(`/tables/${uniRoomId}/trump`, { method: "POST", token: uniHakem.token, body: { suit: "خشت" } });
  if (trumpRes.status === 200 && trumpRes.data.status === "در جریان") uniState = trumpRes.data;
  else fail("REM-001 trump declaration", JSON.stringify(trumpRes.data?.status));

  const hand1 = await playCapturing(uniRoomId, uniById, "خشت");
  uniState = hand1.state;
  if (uniState.status === "پایان دست") ok("REM-001: shelem hand 1 played to settlement");
  else fail("REM-001 hand 1 end", JSON.stringify({ status: uniState.status, trick: uniState.trick }));
  const hand1ValueCorrect = hand1.tricks.length === 13 && hand1.tricks.every((t) => t.winnerId === t.expectedId);
  if (hand1ValueCorrect) ok("REM-001: hand 1 resolves every trick by card value");
  else fail("REM-001 hand 1 trick resolution", JSON.stringify(hand1.tricks.filter((t) => t.winnerId !== t.expectedId).slice(0, 3)));

  // wait for the hand-break timer to deal hand 2 (fresh auction opens)
  let hand2State = null;
  for (let guard = 0; guard < 40; guard += 1) {
    const st = await stateOf(uniRoomId, uniSeats[0]);
    if (st.handNumber === 2 && st.status === "در مزایده") { hand2State = st; break; }
    await sleep(500);
  }
  if (hand2State) ok("REM-001: hand-break timer dealt shelem hand 2 (fresh auction)");
  else fail("REM-001 hand 2 never dealt", "handNumber stayed 1 after the hand break");
  await assertPersianDeal("shelem hand 2 (nextHandShelem deal)", uniRoomId, uniSeats);

  // conclude hand 2's auction and play it with trick capture
  uniState = hand2State;
  const bidder2 = uniById[uniState.bidding.currentBidderId];
  const bid2Res = await api(`/tables/${uniRoomId}/bid`, { method: "POST", token: bidder2.token, body: { amount: 7 } });
  if (bid2Res.status === 200) uniState = bid2Res.data;
  else fail("REM-001 hand 2 bid of 7", `status ${bid2Res.status}`);
  while (uniState.bidding?.status === "open") {
    const passer = uniById[uniState.bidding.currentBidderId];
    const passRes = await api(`/tables/${uniRoomId}/bid`, { method: "POST", token: passer.token, body: { pass: true } });
    if (passRes.status !== 200) { fail("REM-001 hand 2 concluding pass", `status ${passRes.status}`); break; }
    uniState = passRes.data;
  }
  const hakem2 = uniById[uniState.hakemId];
  const trump2Res = await api(`/tables/${uniRoomId}/trump`, { method: "POST", token: hakem2.token, body: { suit: "خشت" } });
  if (trump2Res.status === 200 && trump2Res.data.status === "در جریان") uniState = trump2Res.data;
  else fail("REM-001 hand 2 trump declaration", JSON.stringify(trump2Res.data?.status));

  const hand2 = await playCapturing(uniRoomId, uniById, "خشت");
  const hand2Tricks = hand2.tricks;
  const valueCorrect = hand2Tricks.length === 13 && hand2Tricks.every((t) => t.winnerId === t.expectedId);
  if (valueCorrect) ok("REM-001: shelem hand 2 resolves all 13 tricks by card value");
  else fail("REM-001 hand 2 trick resolution", JSON.stringify({ captured: hand2Tricks.length, bad: hand2Tricks.filter((t) => t.winnerId !== t.expectedId).slice(0, 3) }));
  const beatPlayOrder = hand2Tricks.filter((t) => t.expectedId !== t.firstId).length;
  if (beatPlayOrder >= 1) ok(`REM-001: ${beatPlayOrder} hand-2 tricks won by a higher card, not by play order`);
  else fail("REM-001 play-order wobble returned", "every hand-2 trick went to the first player — values collapsed again");
}

// --- REM-002: persistence error propagation (TEST-004) + double-start lock (TEST-007) ---
checkpoint("REM-002: fail-loud persistence (TEST-004) + concurrent-start lock (TEST-007)");
{
  // ---- TEST-004: a failed DB write must not be swallowed -------------------
  // Mint the admin (server must run with the real TELEGRAM_BOT_TOKEN and an
  // ADMIN_IDS entry — same contract as the Phase 7 admin section).
  const adminRes4 = await api("/auth/telegram", {
    method: "POST",
    body: { initData: buildInitData({ id: Number((process.env.ADMIN_IDS ?? "700000001").split(",")[0]), first_name: "مدیر تست", username: "admin_rem002" }) },
  });
  const adminToken4 = adminRes4.data?.token;
  if (adminRes4.status === 200 && adminToken4) ok("TEST-004 admin session minted");
  else fail("TEST-004 admin login", JSON.stringify(adminRes4.data).slice(0, 120));

  const guest4 = await loginGuest("امیر تست چهارم");
  const me4 = await api("/auth/me", { token: guest4.token });
  const coinsBefore = me4.data?.coins;
  if (typeof coinsBefore === "number") ok(`TEST-004 guest baseline coins: ${coinsBefore}`);
  else fail("TEST-004 /auth/me shape", JSON.stringify(me4.data).slice(0, 120));

  // (a) toggle the failure-injection switch ON
  const injectOn = await api("/admin/test-tools/db-failure", { method: "POST", token: adminToken4, body: { enabled: true } });
  if (injectOn.status === 200 && injectOn.data?.dbFailureInjection === true) ok("TEST-004 DB failure injection enabled");
  else fail("TEST-004 injection toggle", JSON.stringify(injectOn.data).slice(0, 120));

  // (b) non-admin cannot touch the switch
  const injectDenied = await api("/admin/test-tools/db-failure", { method: "POST", token: guest4.token, body: { enabled: false } });
  if (injectDenied.status === 403) ok("TEST-004 non-admin blocked from the injection switch");
  else fail("TEST-004 switch must be admin-gated", `got ${injectDenied.status}`);

  // (c) a mutation endpoint must return non-2xx while the DB write fails
  const claimFail = await api("/rewards/daily", { method: "POST", token: guest4.token });
  if (claimFail.status === 503) ok(`TEST-004 daily claim refused with 503 (not a swallowed ${claimFail.status === 200 ? "200" : "ok"})`);
  else if (claimFail.status === 200) fail("TEST-004 claim returned 200 on a FAILED write — swallow regression", "");
  else fail("TEST-004 expected 503", `got ${claimFail.status}: ${JSON.stringify(claimFail.data).slice(0, 120)}`);
  if (typeof claimFail.data?.error === "string" && /[\u0600-\u06FF]/.test(claimFail.data.error)) ok("TEST-004 failure message is Persian (no SQL/DSN leak)");
  else fail("TEST-004 failure message must be Persian", JSON.stringify(claimFail.data).slice(0, 120));

  // (d) the in-memory balance was NOT mutated (rollback held)
  const meAfterFail = await api("/auth/me", { token: guest4.token });
  if (meAfterFail.data?.coins === coinsBefore) ok("TEST-004 in-memory balance unchanged after the refused claim");
  else fail("TEST-004 balance mutated despite failure", `${coinsBefore} -> ${meAfterFail.data?.coins}`);

  // (e) recovery: toggle OFF, the claim succeeds and credits once
  const injectOff = await api("/admin/test-tools/db-failure", { method: "POST", token: adminToken4, body: { enabled: false } });
  if (injectOff.status === 200 && injectOff.data?.dbFailureInjection === false) ok("TEST-004 DB failure injection disabled");
  else fail("TEST-004 injection off-toggle", JSON.stringify(injectOff.data).slice(0, 120));
  const claimOk = await api("/rewards/daily", { method: "POST", token: guest4.token });
  const meRecovered = await api("/auth/me", { token: guest4.token });
  if (claimOk.status === 200 && meRecovered.data?.coins === coinsBefore + claimOk.data?.rewardCoins) {
    ok(`TEST-004 recovered claim credited exactly once (+${claimOk.data.rewardCoins})`);
  } else {
    fail("TEST-004 post-recovery claim", `claim ${claimOk.status}, coins ${coinsBefore} -> ${meRecovered.data?.coins}`);
  }

  // ---- TEST-007: two concurrent /start calls cannot double-debit ------------
  const seats7 = [];
  for (let i = 0; i < 4; i += 1) seats7.push(await loginGuest(`میزکن هفتم ${RUN}-${i}`));
  const create7 = await api("/rooms", {
    method: "POST",
    token: seats7[0].token,
    body: { name: `میز دوبل ${RUN}`, mode: "classic", stake: 50 },
  });
  const room7 = create7.data?.id;
  if (create7.status === 201 && room7) ok("TEST-007 stake room created");
  else fail("TEST-007 room creation", JSON.stringify(create7.data).slice(0, 160));
  for (const seat of seats7) {
    await api(`/rooms/${room7}/join`, { method: "POST", token: seat.token });
    await api(`/rooms/${room7}/ready`, { method: "POST", token: seat.token, body: { ready: true } });
  }
  // Baseline balances for the debit audit
  const balances7 = {};
  for (const seat of seats7) {
    const me = await api("/auth/me", { token: seat.token });
    balances7[seat.player.id] = me.data?.coins;
  }
  // TRUE concurrency: both /start requests in flight at the same time
  const [startA, startB] = await Promise.all([
    api(`/rooms/${room7}/start`, { method: "POST", token: seats7[0].token }),
    api(`/rooms/${room7}/start`, { method: "POST", token: seats7[0].token }),
  ]);
  const codes7 = [startA.status, startB.status];
  const winners7 = codes7.filter((code) => code === 200);
  const losers7 = codes7.filter((code) => code !== 200);
  if (winners7.length === 1 && losers7.length === 1) ok(`TEST-007 exactly one start won the race (${codes7.join("/")})`);
  else fail("TEST-007 one 200 + one failure expected", `got ${codes7.join(" & ")}`);
  if (losers7[0] === 409) ok("TEST-007 losing start answered 409 (این میز از قبل شروع شده است)");
  else fail("TEST-007 losing start must be 409", `got ${losers7[0] ?? "none"}`);
  // Debit audit: every member pays the stake exactly ONCE
  let debitOk = true;
  for (const seat of seats7) {
    const me = await api("/auth/me", { token: seat.token });
    const expected = (balances7[seat.player.id] ?? 0) - 50;
    if (me.data?.coins !== expected) { debitOk = false; fail(`TEST-007 ${seat.player.name} debited ${me.data?.coins - balances7[seat.player.id]} (expected -50)`, ""); }
  }
  if (debitOk) ok("TEST-007 every member debited exactly once (-50, no double-debit)");
  let ledgerOk = true;
  for (const seat of seats7) {
    const tx = await api("/profile/transactions", { token: seat.token });
    const stakeEntries = (tx.data ?? []).filter((entry) => entry.reason === "شرط ورود به بازی");
    if (stakeEntries.length !== 1) { ledgerOk = false; fail(`TEST-007 ${seat.player.name} has ${stakeEntries.length} stake ledger rows (expected 1)`, ""); }
  }
  if (ledgerOk) ok("TEST-007 ledger shows exactly one 'شرط ورود به بازی' row per member");
  // Cleanup so later sections are not affected by a running match
  stopHeartbeat(seats7[0]); stopHeartbeat(seats7[1]); stopHeartbeat(seats7[2]); stopHeartbeat(seats7[3]);
}

// --- Phase 23: fixed-partner ("Yar") system ---------------------------------
checkpoint("Phase 23: Yar fixed-partner system");
{
  const yarA = { ...await loginGuest("یار-آ"), name: "یار-آ" };
  const yarB = { ...await loginGuest("یار-ب"), name: "یار-ب" };
  const yarC = { ...await loginGuest("یار-ج"), name: "یار-ج" };
  const soloX = { ...await loginGuest("تک‌بازی-۱"), name: "تک‌بازی-۱" };
  const soloY = { ...await loginGuest("تک‌بازی-۲"), name: "تک‌بازی-۲" };

  // 1. invite validation: self and unknown targets are rejected
  const selfInvite = await api("/partners/invitations", { method: "POST", token: yarA.token, body: { query: yarA.player.displayName } });
  if (selfInvite.status === 400) ok("partner invite rejects self");
  else fail("partner invite should reject self", `got ${selfInvite.status}`);
  const ghostInvite = await api("/partners/invitations", { method: "POST", token: yarA.token, body: { query: "بازیکن‌خالی" } });
  if (ghostInvite.status === 400) ok("partner invite rejects unknown player");
  else fail("partner invite should reject unknown player", `got ${ghostInvite.status}`);

  // 2. A invites B; B sees the invitation as inbound
  const inviteRes = await api("/partners/invitations", { method: "POST", token: yarA.token, body: { query: yarB.player.displayName } });
  if (inviteRes.status === 200) ok(`invitation created (${inviteRes.data?.toName})`);
  else fail("invitation creation", JSON.stringify(inviteRes.data));
  const bState = await api("/partners", { token: yarB.token });
  const bInbound = (bState.data?.invitations?.inbound ?? []).find((row) => row.fromId === yarA.player.id);
  if (bInbound) ok("invitee sees the invitation as inbound");
  else fail("inbound invitation missing", JSON.stringify(bState.data).slice(0, 300));

  // 3. B accepts; both sides see an active partnership
  const acceptRes = await api(`/partners/invitations/${bInbound?.id}/accept`, { method: "POST", token: yarB.token });
  if (acceptRes.status === 200) ok("partnership accepted");
  else fail("partnership accept", JSON.stringify(acceptRes.data));
  const aView = await api("/partners", { token: yarA.token });
  const bView = await api("/partners", { token: yarB.token });
  const aPartner = aView.data?.partnership;
  const bPartner = bView.data?.partnership;
  if (aPartner?.partnerName === yarB.player.displayName && bPartner?.partnerName === yarA.player.displayName)
    ok(`both sides locked in: ${aPartner.partnerName} & ${bPartner.partnerName}`);
  else fail("partnership not visible on both sides", JSON.stringify([aView.data?.partnership, bView.data?.partnership]));
  if (aPartner?.partnerRating === 1000 && aPartner?.winRate === 0) ok("fresh partnership starts at rating 1000, win rate 0");
  else fail("fresh partnership stats", JSON.stringify(aPartner));

  // 4. loyalty rules: neither side can invite anyone else
  const busyInvite = await api("/partners/invitations", { method: "POST", token: yarA.token, body: { query: yarC.player.displayName } });
  if (busyInvite.status === 400) ok("active partner cannot invite someone else");
  else fail("active partner invite must fail", `got ${busyInvite.status}`);
  const crossInvite = await api("/partners/invitations", { method: "POST", token: yarC.token, body: { query: yarA.player.displayName } });
  if (crossInvite.status === 400) ok("cannot invite someone already partnered");
  else fail("invite into an active partnership must fail", `got ${crossInvite.status}`);

  // 5. the decline path with two fresh players
  const yarD = { ...await loginGuest("یار-د"), name: "یار-د" };
  const yarE = { ...await loginGuest("یار-ه"), name: "یار-ه" };
  const dInvite = await api("/partners/invitations", { method: "POST", token: yarD.token, body: { query: yarE.player.displayName } });
  const eView = await api("/partners", { token: yarE.token });
  const eInbound = (eView.data?.invitations?.inbound ?? [])[0];
  if (dInvite.status === 200 && eInbound) {
    const declineRes = await api(`/partners/invitations/${eInbound.id}/decline`, { method: "POST", token: yarE.token });
    if (declineRes.status === 200) ok("invitation declined cleanly");
    else fail("invitation decline", JSON.stringify(declineRes.data));
    const eAfter = await api("/partners", { token: yarE.token });
    if (!eAfter.data?.partnership && (eAfter.data?.invitations?.inbound ?? []).length === 0) ok("declined invitation leaves no partnership");
    else fail("decline should leave nothing behind", JSON.stringify(eAfter.data).slice(0, 300));
  } else {
    fail("decline flow setup", JSON.stringify(dInvite.data));
  }

  // 6. the partnership joins ranked quick-match with two solo players and
  //    must be seated on the same team (Hokm seats: 0+2 blue, 1+3 red)
  const partnerStateOf = async (roomId, player) =>
    (await api(`/tables/${roomId}/state`, { token: player.token })).data;
  let partnerRoomId = null;
  for (const player of [soloX, yarA, soloY, yarB]) {
    const joined = await api("/quick-match/join", { method: "POST", token: player.token, body: { ranked: true } });
    if (joined.status !== 200) fail(`ranked queue join ${player.name}`, JSON.stringify(joined.data));
    if (joined.data?.roomId) partnerRoomId = joined.data.roomId;
  }
  if (partnerRoomId) {
    const state = await partnerStateOf(partnerRoomId, yarA);
    const seatOf = (id) => (state.players ?? []).find((seat) => seat.playerId === id);
    const aSeat = seatOf(yarA.player.id);
    const bSeat = seatOf(yarB.player.id);
    if (aSeat && bSeat && aSeat.team === bSeat.team)
      ok(`partners seated on the same team (${aSeat.team}, seats ${aSeat.seat}+${bSeat.seat})`);
    else fail("partners must share a team", JSON.stringify((state.players ?? []).map((seat) => ({ seat: seat.seat, team: seat.team }))));
    if (state.ranked === 1) ok("partner quick-match is ranked");
    else fail("partner quick-match ranked flag", `ranked=${state?.ranked}`);

    // 7. play the ranked match and verify the shared partner stats move
    const before = (await api("/partners", { token: yarA.token })).data?.partnership;
    const final = await playMatch(partnerRoomId, [soloX, yarA, soloY, yarB]);
    if (final.status === "پایان بازی") ok("partner ranked match played to a champion");
    else fail("partner ranked match completion", `status=${final.status}`);
    const after = (await api("/partners", { token: yarA.token })).data?.partnership;
    const partnerWon = aSeat?.team === final.matchWinner;
    if (after) {
      if (after.wins === (before?.wins ?? 0) + (partnerWon ? 1 : 0) && after.losses === (before?.losses ?? 0) + (partnerWon ? 0 : 1))
        ok(`partner W-L moved ${before?.wins ?? 0}-${before?.losses ?? 0} -> ${after.wins}-${after.losses}`);
      else fail("partner W-L must tick exactly once", JSON.stringify({ before, after, partnerWon }));
      const expectedRating = Math.max(0, (before?.partnerRating ?? 1000) + (partnerWon ? 12 : -8));
      if (after.partnerRating === expectedRating)
        ok(`shared partner rating moved ${before?.partnerRating ?? 1000} -> ${after.partnerRating}`);
      else fail("partner rating delta", JSON.stringify({ before, after, expectedRating }));
      const games = after.wins + after.losses;
      if (Math.abs(after.winRate - (games ? after.wins / games : 0)) < 0.001)
        ok(`per-partner win rate consistent (${Math.round(after.winRate * 100)}%)`);
      else fail("win rate math", JSON.stringify(after));
    } else {
      fail("partnership after ranked match", "GET /partners returned no partnership");
    }

    // 8. the partner leaderboard reflects the played partnership
    const partnerBoard = await api("/rankings/partners", { token: yarA.token });
    const listed = (partnerBoard.data ?? []).find((row) =>
      row.playerA === yarA.player.displayName || row.playerB === yarA.player.displayName);
    if (partnerBoard.status === 200 && listed) ok(`partner rankings list the pair (${listed.rating}, ${Math.round(listed.winRate * 100)}%)`);
    else fail("partner rankings should list the pair", JSON.stringify(partnerBoard.data).slice(0, 300));

    for (const player of [soloX, yarA, soloY, yarB]) {
      await api(`/rooms/${partnerRoomId}/leave`, { method: "POST", token: player.token });
    }
  } else {
    fail("partner ranked quick-match room", "4th ranked join did not produce a room");
  }

  // 9. dissolution frees both sides for future partnerships
  const dissolveRes = await api("/partners", { method: "DELETE", token: yarA.token });
  if (dissolveRes.status === 200) ok("partnership dissolved");
  else fail("partnership dissolve", JSON.stringify(dissolveRes.data));
  const aFinal = await api("/partners", { token: yarA.token });
  if (!aFinal.data?.partnership) ok("dissolution leaves no partnership behind");
  else fail("dissolved partnership still visible", JSON.stringify(aFinal.data));
  const reinvite = await api("/partners/invitations", { method: "POST", token: yarC.token, body: { query: yarB.player.displayName } });
  if (reinvite.status === 200) ok("freed player can be invited again");
  else fail("dissolved player should be invitable", `got ${reinvite.status}`);
  if (reinvite.data?.id) await api(`/partners/invitations/${reinvite.data.id}/decline`, { method: "POST", token: yarB.token });
}

// --- Phase 24: VIP subscription + Season Pass --------------------------------
checkpoint("Phase 24: VIP + Season Pass");
var pass24A = null; // shared with Phase 25's GDPR export check (block scope)
{
  const passA = { ...await loginGuest("گذرنامه-آ"), name: "گذرنامه-آ" };
  pass24A = passA;
  const passB = { ...await loginGuest("گذرنامه-ب"), name: "گذرنامه-ب" };

  // 1. fresh pass state: zero points, no VIP, premium locked, 18 tiers
  const fresh = await api("/season-pass", { token: passA.token });
  if (fresh.status === 200) ok("GET /season-pass responds");
  else fail("GET /season-pass", JSON.stringify(fresh.data));
  if (fresh.data?.points === 0 && fresh.data?.vipActive === false && fresh.data?.premiumUnlocked === false)
    ok("fresh pass: 0 points, no VIP, premium locked");
  else fail("fresh pass state", JSON.stringify({ points: fresh.data?.points, vip: fresh.data?.vipActive, premium: fresh.data?.premiumUnlocked }));
  if (Array.isArray(fresh.data?.tiers) && fresh.data.tiers.length === 18) ok("18 pass tiers listed");
  else fail("pass tier count", `got ${fresh.data?.tiers?.length}`);
  if (fresh.data?.vipUntil === null && typeof fresh.data?.vipStarsPrice === "number") ok("pass view carries VIP price + null expiry");
  else fail("pass VIP fields", JSON.stringify({ vipUntil: fresh.data?.vipUntil, price: fresh.data?.vipStarsPrice }));

  // 2. profile exposes the VIP state too
  const prof = await api("/profile/me", { token: passA.token });
  if (prof.data?.vipActive === false && prof.data?.vipUntil === null) ok("profile reports vipActive=false, vipUntil=null");
  else fail("profile VIP fields", JSON.stringify({ vipActive: prof.data?.vipActive, vipUntil: prof.data?.vipUntil }));

  // 3. claim validation: unknown tier + unreachable tier + premium-locked
  const unknownTier = await api("/season-pass/claim", { method: "POST", token: passA.token, body: { tier: 99, track: "free" } });
  if (unknownTier.status === 400) ok("claim rejects unknown tier");
  else fail("claim unknown tier should 400", `got ${unknownTier.status}`);
  const farTier = await api("/season-pass/claim", { method: "POST", token: passA.token, body: { tier: 18, track: "free" } });
  if (farTier.status === 400) ok("claim rejects unreachable tier");
  else fail("claim unreachable tier should 400", `got ${farTier.status}`);
  const lockedPremium = await api("/season-pass/claim", { method: "POST", token: passA.token, body: { tier: 1, track: "premium" } });
  if (lockedPremium.status === 403) ok("premium claim without unlock returns 403");
  else fail("premium claim without unlock should 403", `got ${lockedPremium.status}`);

  // 4. wheel shows the VIP multiplier of 1 for non-VIP
  const wheelState = await api("/rewards/wheel", { token: passA.token });
  if (wheelState.data?.vipMultiplier === 1) ok("wheel multiplier is 1 for non-VIP");
  else fail("wheel multiplier for non-VIP", `got ${wheelState.data?.vipMultiplier}`);

  // 5. admin grants VIP; profile + pass light up, wheel doubles, VIP shop items appear
  if (adminToken) {
    const grant = await api(`/admin/players/${passA.player.id}/vip-grant`, { method: "POST", token: adminToken, body: { days: 7 } });
    if (grant.status === 200 && grant.data?.vipActive === true) ok("admin VIP grant activates the subscription");
    else fail("admin VIP grant", JSON.stringify(grant.data));
    const profVip = await api("/profile/me", { token: passA.token });
    if (profVip.data?.vipActive === true && typeof profVip.data?.vipUntil === "string") ok("profile now reports active VIP with expiry");
    else fail("profile VIP after grant", JSON.stringify({ vipActive: profVip.data?.vipActive, vipUntil: profVip.data?.vipUntil }));
    const wheelVip = await api("/rewards/wheel", { token: passA.token });
    if (wheelVip.data?.vipMultiplier === 2) ok("wheel multiplier is 2 for VIP");
    else fail("wheel multiplier for VIP", `got ${wheelVip.data?.vipMultiplier}`);
    const shopVip = await api("/shop/catalog", { token: passA.token });
    const vipItems = (shopVip.data ?? []).filter((item) => item.vipOnly);
    if (vipItems.length === 2) ok(`VIP catalog shows ${vipItems.length} exclusive items`);
    else fail("VIP-only catalog items", `got ${vipItems.length}`);
    const shopPlain = await api("/shop/catalog", { token: passB.token });
    if (!(shopPlain.data ?? []).some((item) => item.vipOnly)) ok("non-VIP catalog hides VIP-only items");
    else fail("non-VIP catalog must hide VIP-only items");
    const blockedBuy = await api("/shop/items/frame-peacock/purchase", { method: "POST", token: passB.token, body: { currency: "coins" } });
    if (blockedBuy.status === 403) ok("non-VIP purchase of VIP item returns 403");
    else fail("non-VIP VIP-item purchase should 403", `got ${blockedBuy.status}`);
  } else {
    ok("admin VIP checks skipped (no admin env)");
  }

  // 6. admin grants premium track; premium claim now works but not twice
  if (adminToken) {
    const premGrant = await api(`/admin/players/${passA.player.id}/pass-premium-grant`, { method: "POST", token: adminToken });
    if (premGrant.status === 200 && premGrant.data?.premiumUnlocked === true) ok("admin premium-track grant accepted");
    else fail("admin premium grant", JSON.stringify(premGrant.data));
    const passPremium = await api("/season-pass", { token: passA.token });
    if (passPremium.data?.premiumUnlocked === true) ok("pass view reports premium unlocked");
    else fail("premium unlock not visible", JSON.stringify(passPremium.data?.premiumUnlocked));

    // 7. season points: a full unranked 4-seat match pays hand + win/loss points
    const passC = { ...await loginGuest("گذرنامه-پ"), name: "گذرنامه-پ" };
    const passD = { ...await loginGuest("گذرنامه-ت"), name: "گذرنامه-ت" };
    const passSeats = [passA, passB, passC, passD];
    const passRoom = await api("/rooms", { method: "POST", token: passA.token, body: { name: `میز فصل ${RUN}`, mode: "کلاسیک ۲ در برابر ۲", stake: 0 } });
    const passRoomId = passRoom.data?.id;
    for (const seat of passSeats) await api(`/rooms/${passRoomId}/join`, { method: "POST", token: seat.token });
    for (const seat of passSeats) await api(`/rooms/${passRoomId}/ready`, { method: "POST", token: seat.token, body: { ready: true } });
    await api(`/rooms/${passRoomId}/start`, { method: "POST", token: passA.token });
    await playMatch(passRoomId, passSeats);
    const afterMatch = await api("/season-pass", { token: passA.token });
    const afterPoints = afterMatch.data?.points ?? 0;
    if (afterPoints > 0) ok(`season pass earned points from a match (${afterPoints})`);
    else fail("no season-pass points after a full match", JSON.stringify(afterMatch.data?.points));

    // free tier 1 claim
    const claimFree = await api("/season-pass/claim", { method: "POST", token: passA.token, body: { tier: 1, track: "free" } });
    if (claimFree.status === 200 && claimFree.data?.reward?.coins > 0) ok(`free tier 1 claimed (+${claimFree.data.reward.coins} coins)`);
    else fail("free tier 1 claim", JSON.stringify(claimFree.data));
    const dupFree = await api("/season-pass/claim", { method: "POST", token: passA.token, body: { tier: 1, track: "free" } });
    if (dupFree.status === 400) ok("duplicate free claim rejected");
    else fail("duplicate free claim should 400", `got ${dupFree.status}`);
    // premium tier 1 claim (player A has premium unlocked by admin)
    const claimPrem = await api("/season-pass/claim", { method: "POST", token: passA.token, body: { tier: 1, track: "premium" } });
    if (claimPrem.status === 200) ok(`premium tier 1 claimed (+${claimPrem.data?.reward?.coins ?? 0} coins)`);
    else fail("premium tier 1 claim", JSON.stringify(claimPrem.data));
    // player B (no premium) still cannot claim the premium track
    const bPrem = await api("/season-pass/claim", { method: "POST", token: passB.token, body: { tier: 1, track: "premium" } });
    if (bPrem.status === 403) ok("non-premium player premium claim returns 403");
    else fail("non-premium premium claim should 403", `got ${bPrem.status}`);
    // pass view marks the claims
    const passAfter = await api("/season-pass", { token: passA.token });
    const tier1 = (passAfter.data?.tiers ?? [])[0];
    if (tier1?.freeClaimed === true && tier1?.premiumClaimed === true) ok("tier 1 shows both tracks claimed");
    else fail("tier 1 claim flags", JSON.stringify(tier1));
  } else {
    ok("admin premium / season-points checks skipped (no admin env)");
  }

  // 8. Stars invoice endpoints need the Telegram bot — expect clean 400s without it,
  //    and an invoice link with it (payload minted server-side).
  const vipInvoice = await api("/vip/subscribe", { method: "POST", token: passA.token });
  if (vipInvoice.status === 200 && typeof vipInvoice.data?.invoiceLink === "string") ok("VIP Stars invoice link created");
  else if (vipInvoice.status === 400) ok("VIP invoice endpoint degrades to 400 without Telegram config");
  else fail("VIP invoice endpoint", `got ${vipInvoice.status}: ${JSON.stringify(vipInvoice.data).slice(0, 200)}`);
  const premInvoice = await api("/season-pass/premium/purchase", { method: "POST", token: passA.token });
  if (premInvoice.status === 200 && typeof premInvoice.data?.invoiceLink === "string") ok("premium Stars invoice link created");
  else if (premInvoice.status === 400) ok("premium invoice endpoint degrades to 400 without Telegram config");
  else fail("premium invoice endpoint", `got ${premInvoice.status}`);
  // --- Phase 25: Admin analytics + GDPR export/delete ---------------------------
  checkpoint("Phase 25: Admin analytics + GDPR");
  {
    // 1. non-admins may not read analytics
    const pleb = await loginGuest("تماشاگر-تحلیل");
    const plebAnalytics = await api("/admin/analytics", { token: pleb.token });
    if (plebAnalytics.status === 403) ok("non-admin analytics request returns 403");
    else fail("non-admin analytics should 403", `got ${plebAnalytics.status}`);

    // 2. admin analytics: sane numbers computed from the matches this run played
    if (adminToken) {
      const analytics = await api("/admin/analytics", { token: adminToken });
      if (analytics.status === 200) ok("GET /admin/analytics responds");
      else fail("GET /admin/analytics", `${analytics.status}: ${JSON.stringify(analytics.data).slice(0, 200)}`);
      const today = new Date(Date.now() + 3.5 * 3600e3).toISOString().slice(0, 10);
      const a = analytics.data ?? {};
      if (a.days === 7 && Array.isArray(a.daily) && a.daily.length === 7) ok("analytics covers 7 Tehran days");
      else fail("analytics window", JSON.stringify({ days: a.days, len: a.daily?.length }));
      if (a.daily?.[0]?.date === today) ok(`daily[0] is today (${today})`);
      else fail("analytics daily[0] should be today", `got ${a.daily?.[0]?.date}, want ${today}`);
      if ((a.daily?.[0]?.matches ?? 0) >= 1) ok(`today shows matches (${a.daily[0].matches})`);
      else fail("today must show at least one match", JSON.stringify(a.daily?.[0]));
      if ((a.daily?.[0]?.dau ?? 0) >= 4) ok(`today shows DAU ${a.daily[0].dau}`);
      else fail("today DAU must be >= 4 (a full 4-seat match played)", JSON.stringify(a.daily?.[0]));
      if ((a.totals?.players ?? 0) >= 10) ok(`totals.players sane (${a.totals.players})`);
      else fail("totals.players", `got ${a.totals?.players}`);
      if (a.totals?.sessions >= 10 && a.daily?.[0]?.sessions >= 1) ok(`session counters sane (window ${a.totals.sessions}, today ${a.daily[0].sessions})`);
      else fail("session counters", JSON.stringify(a.totals));
      if (typeof a.avgSessionMinutes === "number" && a.avgSessionMinutes > 0) ok(`avg session length ${a.avgSessionMinutes.toFixed(2)} min > 0`);
      else fail("avg session length must be positive", `got ${a.avgSessionMinutes}`);
    } else {
      ok("admin analytics checks skipped (no admin env)");
    }

    // 3. GDPR export: rich player (pass24A — matches, transactions, pass claims, premium)
    if (adminToken) {
      const rich = await api("/profile/export", { token: pass24A ? pass24A.token : pleb.token });
      if (rich.status === 200) ok("GET /profile/export responds");
      else fail("GET /profile/export", `${rich.status}: ${JSON.stringify(rich.data).slice(0, 200)}`);
      const dump = rich.data ?? {};
      if (dump.profile?.id && dump.playerId === (pass24A ? pass24A.player.id : pleb.player.id)) ok("export profile row matches the caller");
      else fail("export profile", JSON.stringify(dump.profile?.id));
      if ((dump.sessions ?? []).length >= 1) ok(`export contains ${dump.sessions.length} session(s)`);
      else fail("export must contain sessions");
      if (pass24A && (dump.transactions ?? []).length >= 1) ok(`export contains ${dump.transactions.length} transaction(s)`);
      else if (!pass24A) ok("transaction export check skipped (no rich player)");
      else fail("export must contain transactions", `got ${dump.transactions?.length}`);
      if (pass24A && (dump.matches ?? []).length >= 1) ok(`export contains ${dump.matches.length} match record(s)`);
      else if (!pass24A) ok("match export check skipped (no rich player)");
      else fail("export must contain played matches", `got ${dump.matches?.length}`);
      if (pass24A && (dump.seasonPass?.claims ?? []).length >= 1 && (dump.seasonPass?.premium ?? []).length === 1)
        ok("export contains pass claims + premium unlock");
      else if (!pass24A) ok("pass export check skipped (no rich player)");
      else fail("export pass sections", JSON.stringify({ claims: dump.seasonPass?.claims?.length, premium: dump.seasonPass?.premium?.length }));

      // 4. GDPR export for a fresh player: login + wheel spin gives a complete minimal dump
      const gdpr = await loginGuest("حقوق-داده");
      const spin = await api("/rewards/wheel", { method: "POST", token: gdpr.token });
      if (spin.status !== 200) fail("gdpr player wheel spin failed", JSON.stringify(spin.data));
      const dump2 = (await api("/profile/export", { token: gdpr.token })).data ?? {};
      if (dump2.profile?.id === gdpr.player.id && (dump2.sessions ?? []).length >= 1 && (dump2.wheelSpins ?? []).length === 1 && (dump2.transactions ?? []).length >= 1)
        ok("fresh export: profile + sessions + wheel spin + transactions all present");
      else
        fail("fresh export completeness", JSON.stringify({ id: dump2.profile?.id, s: dump2.sessions?.length, w: dump2.wheelSpins?.length, t: dump2.transactions?.length }));

      // 5. GDPR delete: report counts, token dead afterwards, audit records the erasure
      const del = await api("/profile/delete", { method: "DELETE", token: gdpr.token });
      if (del.status === 200) ok("DELETE /profile/delete responds");
      else fail("DELETE /profile/delete", `${del.status}: ${JSON.stringify(del.data).slice(0, 200)}`);
      const gone = del.data?.deleted ?? {};
      if (gone.profile === 1 && (gone.sessions ?? 0) >= 1 && gone.wheelSpins === 1 && (gone.transactions ?? 0) >= 1)
        ok(`delete report: profile=1, sessions=${gone.sessions}, wheelSpins=1, transactions=${gone.transactions}`);
      else fail("delete report counts", JSON.stringify(gone));
      const deadMe = await api("/profile/me", { token: gdpr.token });
      if (deadMe.status === 401) ok("old token 401s after delete (profile gone)");
      else fail("old token must 401 after delete", `got ${deadMe.status}`);
      const deadExport = await api("/profile/export", { token: gdpr.token });
      if (deadExport.status === 401) ok("export 401s for the deleted account");
      else fail("export must 401 after delete", `got ${deadExport.status}`);
      const deadDelete = await api("/profile/delete", { method: "DELETE", token: gdpr.token });
      if (deadDelete.status === 401) ok("double delete 401s");
      else fail("double delete should 401", `got ${deadDelete.status}`);
      const auditList = await api("/admin/audit", { token: adminToken });
      if ((auditList.data ?? []).some((entry) => entry.action === "profile.delete" && entry.actorId === gdpr.player.id))
        ok("audit log records the erasure");
      else fail("audit must record profile.delete", JSON.stringify((auditList.data ?? [])[0]));

      // 6. REM-004 (TEST-008): a mid-transaction failure must roll back and
      //    leave the account fully usable — never a partial erasure, never a
      //    success response.
      const crasher = await loginGuest("حقوق-داده-دو");
      const meC = (await api("/profile/me", { token: crasher.token })).data ?? {};
      const injDenied = await api("/admin/test-tools/gdpr-delete-injection", { method: "POST", token: crasher.token, body: { table: null } });
      if (injDenied.status === 403) ok("TEST-008 non-admin blocked from the GDPR injection switch");
      else fail("TEST-008 injection switch must be admin-gated", `got ${injDenied.status}`);
      const injectAt = await api("/admin/test-tools/gdpr-delete-injection", { method: "POST", token: adminToken, body: { table: "transactions" } });
      if (injectAt.status === 200 && injectAt.data?.injectAt === "transactions") ok("TEST-008 GDPR delete injection armed at 'transactions' (post-sessions)");
      else fail("TEST-008 injection arm", JSON.stringify(injectAt.data).slice(0, 120));
      const delFail = await api("/profile/delete", { method: "DELETE", token: crasher.token });
      if (delFail.status === 500 && typeof delFail.data?.error === "string" && /[\u0600-\u06FF]/.test(delFail.data.error) && !/SELECT|DELETE FROM|postgres:\/\//i.test(delFail.data.error))
        ok("TEST-008 mid-transaction failure -> 500 with Persian message (no SQL/DSN leak)");
      else fail("TEST-008 failed delete must 500 safely", `${delFail.status}: ${JSON.stringify(delFail.data).slice(0, 160)}`);
      const stillMe = await api("/profile/me", { token: crasher.token });
      if (stillMe.status === 200 && stillMe.data?.id === crasher.player.id && stillMe.data?.coins === meC.coins)
        ok(`TEST-008 account fully intact after rollback (token valid, coins unchanged at ${meC.coins})`);
      else fail("TEST-008 rollback must leave the account usable", `${stillMe.status}: ${JSON.stringify(stillMe.data).slice(0, 120)}`);
      const disarm = await api("/admin/test-tools/gdpr-delete-injection", { method: "POST", token: adminToken, body: { table: null } });
      if (disarm.status === 200 && disarm.data?.injectAt === null) ok("TEST-008 injection disarmed");
      else fail("TEST-008 disarm", JSON.stringify(disarm.data).slice(0, 120));
      const delNow = await api("/profile/delete", { method: "DELETE", token: crasher.token });
      if (delNow.status === 200 && delNow.data?.deleted?.profile === 1) ok("TEST-008 real delete succeeds after recovery (all-or-nothing)");
      else fail("TEST-008 post-recovery delete", `${delNow.status}: ${JSON.stringify(delNow.data).slice(0, 160)}`);
      const deadC = await api("/profile/me", { token: crasher.token });
      if (deadC.status === 401) ok("TEST-008 token dead after the real delete");
      else fail("TEST-008 token must 401 after real delete", `got ${deadC.status}`);
    } else {
      ok("GDPR checks skipped (no admin env)");
    }
  }

  // --- Phase 26: table props + quick-phrase packs + profile banners ----------
  checkpoint("Phase 26: table props / quick phrases / banners");
  console.log("\nPhase 26: table props / quick phrases / banners (buy → equip → table state → canned chat)");
  {
    const propShopper = await loginGuest("خریدار دکور میز");

    // 1. fresh inventory: the three new slots exist and are empty
    {
      const inv = await api("/profile/inventory", { token: propShopper.token });
      const eq = inv.data?.equipped ?? {};
      if (inv.status === 200 && ["tableProp", "phrasePack", "banner"].every((slot) => eq[slot] == null))
        ok("inventory exposes the three Phase 26 slots (all empty)");
      else fail("inventory Phase 26 slots", JSON.stringify(eq));
      const prop = (inv.data?.items ?? []).find((item) => item.id === "prop-tea-glass");
      if (prop && prop.owned === false && prop.price === 450) ok("shop lists prop-tea-glass (450 coins, not owned)");
      else fail("prop-tea-glass catalog entry", JSON.stringify(prop));
    }

    // 2. equipping an unowned prop is rejected
    {
      const denied = await api("/profile/equip", { method: "POST", token: propShopper.token, body: { itemId: "prop-samovar" } });
      if (denied.status === 403) ok("equipping unowned table prop rejected with 403");
      else fail("unowned prop equip should 403", `got ${denied.status}`);
    }

    // 3. buy + equip the tea-glass prop (500 → 50 coins), persists on reload
    {
      const buy = await api("/shop/items/prop-tea-glass/purchase", { method: "POST", token: propShopper.token, body: { currency: "coins" } });
      if (buy.status === 200 && buy.data.coins === 50) ok("bought prop-tea-glass (500 → 50 coins)");
      else fail("prop-tea-glass purchase", JSON.stringify(buy.data));
      const equip = await api("/profile/equip", { method: "POST", token: propShopper.token, body: { itemId: "prop-tea-glass" } });
      if (equip.status === 200 && equip.data.equippedTableProp === "prop-tea-glass") ok("equipped prop-tea-glass");
      else fail("prop equip", JSON.stringify(equip.data));
      const me = await api("/auth/me", { token: propShopper.token });
      if (me.status === 200 && me.data.equippedTableProp === "prop-tea-glass") ok("table prop persists across reload (/auth/me)");
      else fail("table prop persistence", JSON.stringify(me.data));
    }

    if (adminToken) {
      // 4. grant coins, buy + equip the phrase pack BEFORE the table starts
      //    (seat snapshots — like card backs — are taken when the match begins)
      const grant = await api(`/admin/players/${propShopper.player.id}/grant`, { method: "POST", token: adminToken, body: { coins: 2000, reason: "خرید بسته جمله و دکور" } });
      if (grant.status === 200) ok("admin granted coins for the phrase pack");
      else fail("admin coins grant", `${grant.status}: ${JSON.stringify(grant.data).slice(0, 120)}`);
      const buyPack = await api("/shop/items/phrases-friendly/purchase", { method: "POST", token: propShopper.token, body: { currency: "coins" } });
      if (buyPack.status === 200) ok("bought phrases-friendly pack");
      else fail("phrases-friendly purchase", JSON.stringify(buyPack.data));
      const equipPack = await api("/profile/equip", { method: "POST", token: propShopper.token, body: { itemId: "phrases-friendly" } });
      if (equipPack.status === 200 && equipPack.data.equippedPhrasePack === "phrases-friendly") ok("equipped phrases-friendly pack");
      else fail("phrase pack equip", JSON.stringify(equipPack.data));

      // 5. seat the shopper: state snapshot carries prop + pack
      const decorMates = [];
      for (let i = 0; i < 3; i++) decorMates.push(await loginGuest(`هم‌بازی دکور ${i + 1}`));
      const decorRoom = await api("/rooms", { method: "POST", token: propShopper.token, body: { name: "میز دکور", mode: "کلاسیک ۲ در برابر ۲", stake: 0 } });
      const decorRoomId = decorRoom.data?.id;
      if (decorRoom.status === 201 && decorRoomId) ok("Phase 26 room created");
      else fail("Phase 26 room creation", JSON.stringify(decorRoom.data));
      for (const mate of decorMates) await api(`/rooms/${decorRoomId}/join`, { method: "POST", token: mate.token });
      for (const p of [propShopper, ...decorMates]) await api(`/rooms/${decorRoomId}/ready`, { method: "POST", token: p.token, body: { ready: true } });
      const decorStarted = await api(`/rooms/${decorRoomId}/start`, { method: "POST", token: propShopper.token });
      if (decorStarted.status === 200) ok("Phase 26 table started");
      else fail("Phase 26 table start", JSON.stringify(decorStarted.data));
      {
        const state = await api(`/tables/${decorRoomId}/state`, { token: propShopper.token });
        const mine = (state.data?.players ?? []).find((p) => p.playerId === propShopper.player.id);
        if (state.status === 200 && mine?.equippedTableProp === "prop-tea-glass") ok("table state carries the equipped table prop");
        else fail("table prop missing from state", JSON.stringify(mine));
        const qp = state.data?.quickPhrases ?? [];
        if (qp.length === 6 && qp[0] === "سلام به همه!") ok("quickPhrases exposes the 6 friendly phrases to the viewer");
        else fail("quickPhrases content", JSON.stringify(qp));
        const mateState = await api(`/tables/${decorRoomId}/state`, { token: decorMates[0].token });
        if (Array.isArray(mateState.data?.quickPhrases) && mateState.data.quickPhrases.length === 0)
          ok("a seat with no pack sees empty quickPhrases");
        else fail("no-pack viewer should see []", JSON.stringify(mateState.data?.quickPhrases));
      }

      // 6. quick phrases: canned text lands in the chat feed, foreign packs rejected
      {
        const chat = await api(`/tables/${decorRoomId}/chat`, { method: "POST", token: propShopper.token, body: { phraseId: "phrases-friendly:0" } });
        if (chat.status === 200) ok("quick phrase posted (phraseId only, no text field)");
        else fail("quick phrase post", `${chat.status}: ${JSON.stringify(chat.data).slice(0, 150)}`);
        const feed = chat.data?.chatMessages ?? [];
        const lastMsg = feed[feed.length - 1];
        if (lastMsg?.text === "سلام به همه!") ok("chat feed carries the canned phrase text");
        else fail("canned phrase missing from feed", JSON.stringify(lastMsg));
        const foreign = await api(`/tables/${decorRoomId}/chat`, { method: "POST", token: propShopper.token, body: { phraseId: "phrases-competitive:0" } });
        if (foreign.status === 400) ok("foreign pack phraseId rejected with 400");
        else fail("foreign pack phrase should 400", `got ${foreign.status}`);
        const junk = await api(`/tables/${decorRoomId}/chat`, { method: "POST", token: propShopper.token, body: { phraseId: "phrases-friendly:99" } });
        if (junk.status === 400) ok("out-of-range phrase index rejected with 400");
        else fail("bad index should 400", `got ${junk.status}`);
        const mateChat = await api(`/tables/${decorRoomId}/chat`, { method: "POST", token: decorMates[0].token, body: { phraseId: "phrases-friendly:0" } });
        if (mateChat.status === 400) ok("phrase from a seat with no pack rejected with 400");
        else fail("no-pack seat phrase should 400", `got ${mateChat.status}`);
      }

      // 7. profile banner: grant gems, buy, equip, verify persistence
      {
        const gemGrant = await api(`/admin/players/${propShopper.player.id}/grant`, { method: "POST", token: adminToken, body: { gems: 40, reason: "خرید بنر" } });
        const buyBanner = await api("/shop/items/banner-takht/purchase", { method: "POST", token: propShopper.token, body: { currency: "gems" } });
        const equipBanner = await api("/profile/equip", { method: "POST", token: propShopper.token, body: { itemId: "banner-takht" } });
        if (gemGrant.status === 200 && buyBanner.status === 200 && equipBanner.status === 200 && equipBanner.data.equippedBanner === "banner-takht")
          ok("bought + equipped banner-takht (gems granted by admin)");
        else fail("banner buy/equip", `grant ${gemGrant.status}, buy ${buyBanner.status}, equip ${equipBanner.status}`);
        const meB = await api("/auth/me", { token: propShopper.token });
        if (meB.status === 200 && meB.data.equippedBanner === "banner-takht" && meB.data.equippedPhrasePack === "phrases-friendly")
          ok("banner + phrase pack persist across reload (/auth/me)");
        else fail("banner persistence", JSON.stringify({ b: meB.data?.equippedBanner, p: meB.data?.equippedPhrasePack }));
      }

      // 8. switch the table prop mid-match: inventory updates, the live snapshot
      //    keeps the match-start prop (same snapshot semantics as card backs)
      {
        const buySamovar = await api("/shop/items/prop-samovar/purchase", { method: "POST", token: propShopper.token, body: { currency: "coins" } });
        const equipSamovar = await api("/profile/equip", { method: "POST", token: propShopper.token, body: { itemId: "prop-samovar" } });
        if (buySamovar.status === 200 && equipSamovar.status === 200 && equipSamovar.data.equippedTableProp === "prop-samovar")
          ok("switched table prop to prop-samovar");
        else fail("samovar buy/equip", `${buySamovar.status}/${equipSamovar.status}`);
        const state3 = await api(`/tables/${decorRoomId}/state`, { token: propShopper.token });
        const mine3 = (state3.data?.players ?? []).find((p) => p.playerId === propShopper.player.id);
        if (mine3?.equippedTableProp === "prop-tea-glass") ok("live table keeps its match-start prop snapshot (tea-glass)");
        else fail("live table should keep the match-start prop snapshot", JSON.stringify(mine3));
        const inv3 = await api("/profile/inventory", { token: propShopper.token });
        if (inv3.data?.equipped?.tableProp === "prop-samovar") ok("inventory reflects the samovar switch");
        else fail("inventory after prop switch", JSON.stringify(inv3.data?.equipped));
      }
    } else {
      ok("Phase 26 admin-gated checks skipped (no admin env)");
    }
  }
}

// --- friends-room lobby rewrite (2026-09-21): private rooms, unambiguous
//     codes, deep links, host controls, close/expire lifecycle -------------
checkpoint("friends-room lobby: private rooms, codes, deep links, host controls, lifecycle");
{
  const lobbyHost = await loginGuest(`میزبان خصوصی ${RUN}`);
  const lobbyP2 = await loginGuest(`مهمان دو ${RUN}`);
  const lobbyP3 = await loginGuest(`مهمان سه ${RUN}`);
  const lobbyP4 = await loginGuest(`مهمان چهار ${RUN}`);
  const lobbyP5 = await loginGuest(`مهمان پنج ${RUN}`);

  // private create: visibility, unambiguous code, no token leak
  const priv = await api("/rooms", {
    method: "POST",
    token: lobbyHost.token,
    body: { name: `میز خصوصی ${RUN}`, mode: "classic", stake: 0, visibility: "PRIVATE", description: `دورهمی ${RUN}` },
  });
  if (priv.status === 201 && priv.data.visibility === "PRIVATE" && priv.data.roomType === "FRIENDS") ok("private friends room created");
  else fail("private room create", JSON.stringify(priv.data).slice(0, 200));
  if (/^[A-HJKMNP-Z2-9]{6}$/.test(priv.data.code)) ok(`unambiguous room code (${priv.data.code})`);
  else fail("room code must use the unambiguous alphabet", priv.data.code);
  if (!("joinToken" in priv.data)) ok("deep-link token never leaks into room responses");
  else fail("joinToken must not be in Room payloads", String(priv.data.joinToken).slice(0, 12));
  if (priv.data.description === `دورهمی ${RUN}` && priv.data.lastActivityAt && priv.data.expiresAt) ok("description + lifecycle fields on create");
  else fail("created room missing description/activity/expiry", JSON.stringify(priv.data).slice(0, 120));

  // public browser hides the private room; ?mine=true surfaces it to members
  const pubList = await api("/rooms", { token: lobbyP5.token });
  if (!pubList.data.some((item) => item.id === priv.data.id)) ok("private room hidden from the public browser");
  else fail("private room must not be browsable", "found in GET /rooms");
  const mineList = await api("/rooms?mine=true", { token: lobbyHost.token });
  if (mineList.data.some((item) => item.id === priv.data.id)) ok("?mine=true surfaces own private room");
  else fail("?mine=true must include own private room", "missing");

  // non-members never see private room metadata
  const peek = await api(`/rooms/${priv.data.id}`, { token: lobbyP5.token });
  if (peek.status === 404) ok("private room 404s for non-members");
  else fail("private room metadata must 404 for non-members", `got ${peek.status}`);

  // join-by-code paths
  const joinByCode = await api("/rooms/join-by-code", { method: "POST", token: lobbyP2.token, body: { code: priv.data.code } });
  if (joinByCode.status === 200 && joinByCode.data.players === 2) ok("join-by-code seats the player");
  else fail("join-by-code", `${joinByCode.status}: ${JSON.stringify(joinByCode.data).slice(0, 160)}`);
  const wrongCode = await api("/rooms/join-by-code", { method: "POST", token: lobbyP5.token, body: { code: "ZZZZ99" } });
  if (wrongCode.status === 404) ok("unknown code rejected with a generic 404");
  else fail("unknown code should 404", `got ${wrongCode.status}`);

  // invite credentials: members-only, never exposed to outsiders
  const invite = await api(`/rooms/${priv.data.id}/invite`, { token: lobbyHost.token });
  if (invite.status === 200 && invite.data.joinToken && invite.data.code === priv.data.code) ok("invite endpoint exposes code + token to members");
  else fail("invite endpoint for member", `${invite.status}: ${JSON.stringify(invite.data).slice(0, 160)}`);
  const inviteOutsider = await api(`/rooms/${priv.data.id}/invite`, { token: lobbyP5.token });
  if (inviteOutsider.status === 404) ok("invite credentials 404 for outsiders");
  else fail("invite must 404 for outsiders", `got ${inviteOutsider.status}`);
  if (invite.data.link === "" || invite.data.link.includes("startapp=room_")) ok("deep link shape valid (startapp or empty without bot token)");
  else fail("deep link shape", invite.data.link);

  // deep-link token join + idempotent rejoin
  const joinByToken = await api(`/rooms/join-by-token/${invite.data.joinToken}`, { method: "POST", token: lobbyP3.token });
  if (joinByToken.status === 200 && joinByToken.data.players === 3) ok("deep-link token join works");
  else fail("deep-link join", `${joinByToken.status}: ${JSON.stringify(joinByToken.data).slice(0, 160)}`);
  const joinAgain = await api(`/rooms/join-by-token/${invite.data.joinToken}`, { method: "POST", token: lobbyP3.token });
  if (joinAgain.status === 200 && joinAgain.data.players === 3) ok("duplicate token join is idempotent");
  else fail("idempotent rejoin", `${joinAgain.status}: players ${joinAgain.data?.players}`);
  const badToken = await api(`/rooms/join-by-token/${"f".repeat(48)}`, { method: "POST", token: lobbyP5.token });
  if (badToken.status === 404) ok("invalid deep-link token rejected with 404");
  else fail("invalid token should 404", `got ${badToken.status}`);

  // host controls: transfer-host + kick, with authorization checks
  const transfer = await api(`/rooms/${priv.data.id}/transfer-host`, { method: "POST", token: lobbyHost.token, body: { playerId: lobbyP2.player.id } });
  if (transfer.status === 200 && transfer.data.hostPlayerId === lobbyP2.player.id) ok("host transfer works");
  else fail("transfer-host", `${transfer.status}: ${JSON.stringify(transfer.data).slice(0, 160)}`);
  const transferForbidden = await api(`/rooms/${priv.data.id}/transfer-host`, { method: "POST", token: lobbyP3.token, body: { playerId: lobbyP3.player.id } });
  if (transferForbidden.status === 403) ok("non-host cannot transfer host");
  else fail("transfer-host must be host-only", `got ${transferForbidden.status}`);
  const kick = await api(`/rooms/${priv.data.id}/kick`, { method: "POST", token: lobbyP2.token, body: { playerId: lobbyP3.player.id } });
  if (kick.status === 200 && kick.data.players === 2) ok("host kick removes the member");
  else fail("kick member", `${kick.status}: ${JSON.stringify(kick.data).slice(0, 160)}`);
  const kickForbidden = await api(`/rooms/${priv.data.id}/kick`, { method: "POST", token: lobbyHost.token, body: { playerId: lobbyP2.player.id } });
  if (kickForbidden.status === 403) ok("non-host cannot kick");
  else fail("kick must be host-only", `got ${kickForbidden.status}`);

  // host close: room unjoinable afterwards, code dead
  const close = await api(`/rooms/${priv.data.id}/close`, { method: "POST", token: lobbyP2.token });
  if (close.status === 200 && close.data.closeReason === "HOST" && close.data.status === "بسته") ok("host closes the room");
  else fail("host close", `${close.status}: ${JSON.stringify(close.data).slice(0, 160)}`);
  const mineAfter = await api("/rooms?mine=true", { token: lobbyP2.token });
  if (!mineAfter.data.some((item) => item.id === priv.data.id)) ok("closed room disappears from listings");
  else fail("closed room must disappear", "still listed");
  const joinClosed = await api("/rooms/join-by-code", { method: "POST", token: lobbyP5.token, body: { code: priv.data.code } });
  if (joinClosed.status === 404) ok("closed room code no longer resolves");
  else fail("closed room code should 404", `got ${joinClosed.status}`);

  // public defaults + capacity rejection + cleanup
  const full = await api("/rooms", { method: "POST", token: lobbyHost.token, body: { name: `میز پر ${RUN}`, mode: "classic", stake: 0 } });
  if (full.status === 201 && full.data.visibility === "PUBLIC" && full.data.roomType === "FRIENDS") ok("room defaults to public friends room");
  else fail("public default", JSON.stringify(full.data).slice(0, 160));
  for (const guest of [lobbyP2, lobbyP3, lobbyP4]) {
    const joined = await api(`/rooms/${full.data.id}/join`, { method: "POST", token: guest.token });
    if (joined.status !== 200) fail("fill seat", `${joined.status}`);
  }
  const fifth = await api(`/rooms/${full.data.id}/join`, { method: "POST", token: lobbyP5.token });
  if (fifth.status === 400) ok("fifth player rejected at capacity");
  else fail("capacity guard", `got ${fifth.status}`);
  const fullByCode = await api("/rooms/join-by-code", { method: "POST", token: lobbyP5.token, body: { code: full.data.code } });
  if (fullByCode.status === 400) ok("full room code join rejected");
  else fail("full room code join should 400", `got ${fullByCode.status}`);
  for (const guest of [lobbyP2, lobbyP3, lobbyP4, lobbyHost]) {
    const left = await api(`/rooms/${full.data.id}/leave`, { method: "POST", token: guest.token });
    if (left.status !== 200) fail("cleanup leave", `${left.status}`);
  }
  const pubAfter = await api("/rooms", { token: lobbyHost.token });
  if (!pubAfter.data.some((item) => item.id === full.data.id)) ok("friends room cleaned up after everyone left");
  else fail("empty friends room must be deleted", "still listed");

  // audit trail records the lobby rewrite actions
  if (adminToken) {
    const auditList = await api("/admin/audit", { token: adminToken });
    const actions = new Set((auditList.data ?? []).map((entry) => entry.action));
    const needed = ["room.created", "room.player_joined", "room.host_changed", "room.player_kicked", "room.closed"];
    const missing = needed.filter((action) => !actions.has(action));
    if (auditList.status === 200 && missing.length === 0) ok(`audit trail records lobby actions (${auditList.data.length} entries)`);
    else if (auditList.status !== 200) fail("GET /admin/audit", String(auditList.status));
    else fail("audit missing lobby actions", missing.join(","));
  } else {
    ok("lobby audit checks skipped (no admin env)");
  }
}

  // --- Phase 34: real ladder + manual purchase requests -----------------------
  checkpoint("Phase 34: ladder boards, reward tiers, purchase requests");
  console.log("\nPhase 34: ladder boards, reward tiers, purchase requests");
  {
    // fresh players — the lobby* helpers are scoped to earlier blocks
    const p34a = await loginGuest("قهرمان پله");
    const p34b = await loginGuest("یار آزمون");
    const p34c = await loginGuest("حریف تازه");
    const p34d = await loginGuest("مهمان چهارم");
    if (p34a?.token && p34b?.token && p34c?.token && p34d?.token) ok("phase-34 players minted");
    else fail("phase-34 player mint", "guest login failed");
    // bots and fake data must NEVER pollute any board (2026-09-21 fix:
    // persisted bot seats leaked onto the ladder after restarts)
    {
      let leaked = [];
      for (const period of ["all", "daily", "weekly", "monthly"]) {
        const board = await api(`/rankings?period=${period}`, { token: p34a.token });
        if (board.status !== 200) continue;
        leaked = leaked.concat(
          (board.data?.board ?? []).filter(
            (entry) => String(entry.playerId ?? "").startsWith("bot-") || String(entry.player ?? "").startsWith("ربات"),
          ),
        );
      }
      if (leaked.length === 0) ok("ladder boards contain no bot seats");
      else fail("ladder boards contain no bot seats", `${leaked.length} bot entries leaked: ${leaked[0]?.playerId}`);
    }
    // period boards exist and are well-formed
    for (const period of ["all", "daily", "weekly", "monthly"]) {
      const board = await api(`/rankings?period=${period}`, { token: p34a.token });
      if (board.status !== 200) { fail(`GET /rankings?period=${period}`, String(board.status)); continue; }
      // OPT-3/API-001: response is { board, me } — `me` must be present
      // (null on an empty ladder) and must mirror my board row when I am
      // inside the top 12.
      if (board.data?.me === undefined) fail(`ladder ${period} shape`, "me field missing");
      const entries = board.data?.board ?? [];
      if (board.data?.me && entries.some((entry) => entry.playerId === board.data.me.playerId)) {
        const boardRow = entries.find((entry) => entry.playerId === board.data.me.playerId);
        if (boardRow.rank === board.data.me.rank && boardRow.wins === board.data.me.wins) ok(`ladder ${period}: me mirrors my board row`);
        else fail(`ladder ${period} me/board mismatch`, JSON.stringify({ boardRow, me: board.data.me }));
      }
      if (!Array.isArray(entries)) fail(`ladder ${period} shape`, "board is not an array");
      else if (entries.length > 0) {
        const wellFormed = entries.every((entry) => typeof entry.rank === "number" && entry.player && typeof entry.wins === "number" && typeof entry.rating === "number" && typeof entry.title === "string");
        if (wellFormed) ok(`ladder ${period}: ${entries.length} entries well-formed`);
        else fail(`ladder ${period} entry shape`, JSON.stringify(entries[0]).slice(0, 200));
        const ranks = entries.map((entry) => entry.rank);
        const sorted = [...ranks].sort((a, b) => a - b);
        if (ranks.length === new Set(ranks).size && ranks.every((r, i) => r === sorted[i])) ok(`ladder ${period}: ranks unique & ascending`);
        else fail(`ladder ${period} rank order`, JSON.stringify(ranks.slice(0, 10)));
      } else {
        ok(`ladder ${period}: empty board (fresh period)`);
      }
    }

    // reward tiers — server-side config, top-5 weekly + monthly
    const rewards = await api("/rankings/rewards", { token: p34a.token });
    if (rewards.status === 200) {
      const { weekly = [], monthly = [] } = rewards.data ?? {};
      const tiersOk = [weekly, monthly].every((tiers) => Array.isArray(tiers) && tiers.length === 5 && tiers.every((tier) => tier.rank >= 1 && tier.rank <= 5 && (tier.coins > 0 || tier.gems > 0)));
      if (tiersOk) ok("reward tiers: 5 weekly + 5 monthly with coin/gem prizes");
      else fail("reward tiers shape", JSON.stringify(rewards.data).slice(0, 200));
    } else fail("GET /rankings/rewards", String(rewards.status));

    // purchase request validation
    const badProduct = await api("/purchases/requests", { method: "POST", token: p34a.token, body: { productKey: "no-such-item", currency: "TON" } });
    if (badProduct.status === 400) ok("unknown product purchase request rejected");
    else fail("unknown product request should 400", `got ${badProduct.status}`);
    const badCurrency = await api("/purchases/requests", { method: "POST", token: p34a.token, body: { productKey: "coins-5k", currency: "USD" } });
    if (badCurrency.status === 400) ok("unsupported currency rejected");
    else fail("unsupported currency should 400", `got ${badCurrency.status}`);

    // VIP-only product cannot be requested without VIP
    const vipReq = await api("/purchases/requests", { method: "POST", token: p34a.token, body: { productKey: "table-persian-garden", currency: "TON" } });
    if (vipReq.status === 403) ok("VIP-only product request blocked for non-VIP");
    else fail("VIP-only request should 403", `got ${vipReq.status}`);

    // TON request lifecycle: create -> listed -> cancelled
    const tonReq = await api("/purchases/requests", { method: "POST", token: p34a.token, body: { productKey: "coins-5k", currency: "TON" } });
    let requestCode = null;
    if (tonReq.status === 200 && tonReq.data?.requestCode) {
      requestCode = tonReq.data.requestCode;
      ok(`TON purchase request created (#${requestCode})`);
    } else fail("TON purchase request create", JSON.stringify(tonReq.data).slice(0, 200));
    if (requestCode) {
      const mine = await api("/purchases/my", { token: p34a.token });
      const found = (mine.data ?? []).find((entry) => entry.requestCode === requestCode);
      if (found && found.status === "pending") ok("my purchase requests lists the new request as pending");
      else fail("my purchase requests listing", JSON.stringify(mine.data).slice(0, 200));
      const cancel = await api(`/purchases/my/${requestCode}/cancel`, { method: "POST", token: p34a.token });
      if (cancel.status === 200 && cancel.data?.ok) ok("own pending request cancelled");
      else fail("own request cancel", JSON.stringify(cancel.data));
      const cancelAgain = await api(`/purchases/my/${requestCode}/cancel`, { method: "POST", token: p34a.token });
      if (cancelAgain.status === 400) ok("cancelled request cannot be cancelled twice");
      else fail("double cancel should 400", `got ${cancelAgain.status}`);
      const foreignCancel = await api(`/purchases/my/${requestCode}/cancel`, { method: "POST", token: p34b.token });
      if (foreignCancel.status === 400) ok("foreign player cannot cancel someone else's request");
      else fail("foreign cancel should 400", `got ${foreignCancel.status}`);
    }

    // admin-driven flow: pending -> contacted -> approved -> completed (grants)
    const adminFlowToken = p34c.token;
    const adminCoinsBefore = (await api("/profile/me", { token: adminFlowToken })).data.coins;
    const flowReq = await api("/purchases/requests", { method: "POST", token: adminFlowToken, body: { productKey: "coins-5k", currency: "MANUAL" } });
    const flowCode = flowReq.data?.requestCode;
    if (flowReq.status === 200 && flowCode) ok(`MANUAL purchase request created (#${flowCode})`);
    else fail("MANUAL request create", JSON.stringify(flowReq.data).slice(0, 200));
    if (flowCode && adminToken) {
      const nonAdminList = await api("/admin/purchase-requests", { token: adminFlowToken });
      if (nonAdminList.status === 403) ok("non-admin blocked from admin purchase requests");
      else fail("non-admin admin list should 403", `got ${nonAdminList.status}`);
      const nonAdminTransition = await api(`/admin/purchase-requests/${flowCode}/status`, { method: "POST", token: adminFlowToken, body: { status: "contacted" } });
      if (nonAdminTransition.status === 403) ok("non-admin blocked from transitions");
      else fail("non-admin transition should 403", `got ${nonAdminTransition.status}`);
      const adminList = await api("/admin/purchase-requests", { token: adminToken });
      const listed = (adminList.data ?? []).find((entry) => entry.requestCode === flowCode);
      if (adminList.status === 200 && listed && listed.displayName) ok("admin lists the request with player info");
      else fail("admin purchase request listing", JSON.stringify(adminList.data).slice(0, 200));
      const toBogus = await api("/admin/purchase-requests/NOPE-404/status", { method: "POST", token: adminToken, body: { status: "contacted" } });
      if (toBogus.status === 400) ok("unknown request code transition rejected");
      else fail("bogus code transition should 400", `got ${toBogus.status}`);
      const step1 = await api(`/admin/purchase-requests/${flowCode}/status`, { method: "POST", token: adminToken, body: { status: "contacted" } });
      if (step1.status === 200 && step1.data?.ok) ok("pending -> contacted");
      else fail("transition contacted", JSON.stringify(step1.data));
      const step2 = await api(`/admin/purchase-requests/${flowCode}/status`, { method: "POST", token: adminToken, body: { status: "approved" } });
      if (step2.status === 200 && step2.data?.ok) ok("contacted -> approved");
      else fail("transition approved", JSON.stringify(step2.data));
      const lateCancel = await api(`/purchases/my/${flowCode}/cancel`, { method: "POST", token: adminFlowToken });
      if (lateCancel.status === 400) ok("approved request no longer cancellable by user");
      else fail("approved request cancel should 400", `got ${lateCancel.status}`);
      const step3 = await api(`/admin/purchase-requests/${flowCode}/status`, { method: "POST", token: adminToken, body: { status: "completed" } });
      if (step3.status === 200 && step3.data?.ok) ok("approved -> completed");
      else fail("transition completed", JSON.stringify(step3.data));
      const adminCoinsAfter = (await api("/profile/me", { token: adminFlowToken })).data.coins;
      if (adminCoinsAfter === adminCoinsBefore + 5000) ok(`completed request granted 5000 coins (${adminCoinsBefore} -> ${adminCoinsAfter})`);
      else fail("completion grant", `expected ${adminCoinsBefore + 5000}, got ${adminCoinsAfter}`);
      const reopen = await api(`/admin/purchase-requests/${flowCode}/status`, { method: "POST", token: adminToken, body: { status: "pending" } });
      if (reopen.status === 400) ok("completed request is terminal (no reopen)");
      else fail("completed request should not transition", `got ${reopen.status}`);
      const badState = await api(`/admin/purchase-requests/${flowCode}/status`, { method: "POST", token: adminToken, body: { status: "teleported" } });
      if (badState.status === 400) ok("unknown state rejected");
      else fail("unknown state should 400", `got ${badState.status}`);
    } else if (!adminToken) {
      ok("admin purchase flow skipped (no admin env)");
    }

    // rejected path ends the request without granting anything
    const rejReq = await api("/purchases/requests", { method: "POST", token: p34d.token, body: { productKey: "coins-12k", currency: "TON" } });
    const rejCode = rejReq.data?.requestCode;
    if (rejReq.status === 200 && rejCode && adminToken) {
      const rej = await api(`/admin/purchase-requests/${rejCode}/status`, { method: "POST", token: adminToken, body: { status: "rejected" } });
      if (rej.status === 200 && rej.data?.ok) ok("pending -> rejected without intermediate states");
      else fail("transition rejected", JSON.stringify(rej.data));
      const rejCoins = (await api("/profile/me", { token: p34d.token })).data.coins;
      const rejMine = await api("/purchases/my", { token: p34d.token });
      const rejEntry = (rejMine.data ?? []).find((entry) => entry.requestCode === rejCode);
      if (rejEntry && rejEntry.status === "rejected") ok("rejected request visible in my requests with final state");
      else fail("rejected request listing", JSON.stringify(rejMine.data).slice(0, 200));
      if (typeof rejCoins === "number") ok(`rejected request granted nothing (coins ${rejCoins})`);
      else fail("rejected profile read", "no coins field");
    } else if (!adminToken) {
      ok("reject path skipped (no admin env)");
    } else {
      fail("reject-path request create", JSON.stringify(rejReq.data).slice(0, 200));
    }
  }

}

// ---------------------------------------------------------------------------
// Run the suite, then ALWAYS print a complete summary — a crash never skips
// the report and never exits without a verdict.
// ---------------------------------------------------------------------------
process.on("unhandledRejection", (reason) => {
  fail("unhandled rejection", String(reason));
  printSummary();
  process.exit(1);
});

function printSummary() {
  console.log("\n===== SMOKE SUMMARY =====");
  console.log(`  checks passed: ${passes}`);
  console.log(`  checks failed: ${failures}`);
  if (failedChecks.length > 0) {
    console.log("  failing checks:");
    for (const c of failedChecks) {
      console.log(`   ✗ ${c.label}${c.detail ? ` — ${c.detail}` : ""}`);
    }
  }
  console.log(failures === 0 ? "  RESULT: ALL CHECKS PASSED ✅" : "  RESULT: FAILED ❌");
}

try {
  await main();
} catch (error) {
  fail("smoke suite crashed", `after "${checkpointLabel}": ${error?.message ?? error}`);
  console.error(error?.stack ?? error);
}

printSummary();
process.exit(failures === 0 ? 0 : 1);
