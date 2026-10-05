/**
 * Phase 9 — focused turn-timer tests (independent of smoke-multiplayer.mjs).
 *
 * Verifies against a running dev server (fresh boot recommended):
 *   1. AFK hakem gets an automatic trump after TURN_TIMEOUT_MS.
 *   2. AFK players get automatic lowest-legal-card plays, trick after trick.
 *   3. Hands completed purely by timeouts settle the economy (coins/ledger).
 *   4. A whole match completed by timeouts settles hand + match rewards, and
 *      ALL timers are cleared at game end (health stats reach zero, and no
 *      zombie timer mutates state afterwards).
 *   5. Admin force-close cancels the live timers of a running table.
 *   6. Emptying a room during the hand break cancels the pending hand timer.
 *
 * Deterministic timings: boot the server with small values, e.g.
 *   RATE_LIMIT_PROFILE=test TURN_TIMEOUT_MS=700 HAND_BREAK_MS=600 \
 *   TELEGRAM_BOT_TOKEN=<real-or-test token> ADMIN_IDS=<admin id> pnpm --filter @workspace/api-server run start
 * then:
 *   node scripts/test-timers.mjs
 * (The script reads TURN_TIMEOUT_MS / HAND_BREAK_MS / HANDS_TO_WIN from the
 * environment, defaulting to 700 / 600 / 7 — matching the boot command above.
 * For a fast pass, boot the server with e.g. HANDS_TO_WIN=2 and export the same.)
 */
import { createHmac } from "node:crypto";

const API = process.env.HOKM_API ?? "http://localhost:8080";
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "smoke-test-bot-token";
const TURN_TIMEOUT_MS = Number(process.env.TURN_TIMEOUT_MS ?? 700);
const HAND_BREAK_MS = Number(process.env.HAND_BREAK_MS ?? 600);
// HANDS_TO_WIN — read from env so fast profiles (e.g. HANDS_TO_WIN=2) cut the
// full-AFK section from ~4 min to ~1 min; default matches the classic 7-hand cap.
const MAX_HANDS = Number(process.env.HANDS_TO_WIN ?? 7);
const MATCH_DEADLINE_MS = 5 * 60_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Poll every 120ms until fn() is truthy or the deadline passes; returns the last value. */
const waitFor = async (ms, fn) => {
  const deadline = Date.now() + ms;
  let last;
  while (Date.now() < deadline) {
    last = await fn();
    if (last) return last;
    await sleep(120);
  }
  return last;
};

let passed = 0;
let failed = 0;
const ok = (label) => {
  passed += 1;
  console.log(`  ✓ ${label}`);
};
const fail = (label, detail = "") => {
  failed += 1;
  console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
};
const section = (label) => console.log(`\n--- ${label} ---`);

async function api(path, { method = "GET", token, body } = {}) {
  const response = await fetch(`${API}/api${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

async function health() {
  return (await api("/health/stats")).data ?? {};
}

async function loginGuest(name) {
  const res = await api("/auth/guest", { method: "POST", body: { displayName: name } });
  if (res.status !== 200) throw new Error(`guest login failed: ${res.status}`);
  return { name, token: res.data.token, playerId: res.data.player?.id ?? res.data.playerId };
}

function buildInitData(user) {
  const params = new URLSearchParams();
  params.set("auth_date", String(Math.floor(Date.now() / 1000) - 10));
  params.set("query_id", `timer-${Date.now()}`);
  params.set("user", JSON.stringify(user));
  const pairs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort();
  const secretKey = createHmac("sha256", BOT_TOKEN).update("WebAppData").digest();
  const hash = createHmac("sha256", secretKey).update(pairs.join("\n")).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

/** First admin Telegram id from ADMIN_IDS (fallback: the historical test id). */
const ADMIN_TG_ID = Number((process.env.ADMIN_IDS ?? "700000001").split(",")[0]);

async function loginAdmin() {
  const res = await api("/auth/telegram", {
    method: "POST",
    body: { initData: buildInitData({ id: ADMIN_TG_ID, first_name: "مدیر تایمر", username: "timer_admin" }) },
  });
  if (res.status !== 200) throw new Error(`admin mint failed: ${res.status}`);
  return { name: "مدیر تایمر", token: res.data.token, playerId: res.data.player?.id ?? res.data.playerId };
}

const stateOf = async (roomId, player) =>
  (await api(`/tables/${roomId}/state`, { token: player.token })).data;

/** Spin up a full 4-seat room that is auto-dealt (everyone stays AFK). */
async function makeAfkRoom(label) {
  const run = String(Date.now() % 100000);
  const players = [];
  for (const name of ["آرش", "سارا", "کاوه", "شیرین"].map((base) => `${base}‌${run}${label}`)) {
    players.push(await loginGuest(name));
  }
  const create = await api("/rooms", {
    method: "POST",
    token: players[0].token,
    body: { name: `میز تایمر ${label} ${run}`, mode: "کلاسیک ۲ در برابر ۲", stake: 0 },
  });
  if (create.status >= 300) throw new Error(`room create failed: ${create.status}`);
  const roomId = create.data.id;
  for (const player of players.slice(1)) {
    const join = await api(`/rooms/${roomId}/join`, { method: "POST", token: player.token });
    if (join.status >= 300) throw new Error(`join failed: ${join.status}`);
  }
  for (const player of players) {
    const ready = await api(`/rooms/${roomId}/ready`, {
      method: "POST",
      token: player.token,
      body: { ready: true },
    });
    if (ready.status >= 300) throw new Error(`ready failed: ${ready.status}`);
  }
  const started = await api(`/rooms/${roomId}/start`, { method: "POST", token: players[0].token });
  if (started.status >= 300) throw new Error(`start failed: ${started.status}`);
  // AFK = connected but idle: heartbeat once so the bot sweep does not mark
  // these players "disconnected" mid-deal (which would flip the hakem to the
  // bot-proxy path, whose auto-trump sends no system chat note and races the
  // sweep tick). Presence TTL (45s) covers the timeout-path sections.
  for (const player of players) {
    await api("/auth/heartbeat", { method: "POST", token: player.token });
  }
  // wait for the deal — during the trump phase classic Hokm shows each player
  // only their first five cards (viewFor initialDeal), so the deal is confirmed
  // by a five-card hand while awaitingTrump is still true.
  for (let i = 0; i < 40; i++) {
    const state = await stateOf(roomId, players[0]);
    if (state?.hand?.length === 5 && state.awaitingTrump) return { roomId, players };
    await sleep(250);
  }
  throw new Error("table never auto-dealt");
}

const profileOf = async (player) => (await api("/profile/me", { token: player.token })).data;

const sumCoins = async (players) => {
  const profiles = await Promise.all(players.map((player) => profileOf(player)));
  return profiles.reduce((total, profile) => total + (profile?.coins ?? 0), 0);
};

// ---------------------------------------------------------------------------
section("0. server config");
{
  const healthz = await api("/healthz");
  if (healthz.status === 200) ok("server is up");
  else fail("server healthz", String(healthz.status));

  console.log(`  · TURN_TIMEOUT_MS=${TURN_TIMEOUT_MS} HAND_BREAK_MS=${HAND_BREAK_MS}`);
  if (TURN_TIMEOUT_MS <= 0) {
    fail("TURN_TIMEOUT_MS must be positive for these tests", String(TURN_TIMEOUT_MS));
  } else {
    ok("turn timeout configured");
  }
}

// ---------------------------------------------------------------------------
section("1. automatic trump after the hakem's timeout");
let matchA;
{
  try {
    matchA = await makeAfkRoom("الف");
  } catch (error) {
    fail("room setup", String(error));
    process.exit(1);
  }
  const { roomId, players } = matchA;
  const before = await stateOf(roomId, players[0]);
  if (before.awaitingTrump === true) ok("table waits for the hakem's trump");
  else fail("table is not awaiting trump", JSON.stringify(before).slice(0, 160));

  await sleep(TURN_TIMEOUT_MS + 400);
  const after = await stateOf(roomId, players[0]);
  if (after.awaitingTrump === false && after.trumpSuit) {
    ok(`turn timer auto-declared trump (${after.trumpSuit})`);
  } else {
    fail("turn timer did not auto-declare trump", JSON.stringify(after).slice(0, 160));
  }
  if (after.status === "در جریان" && after.currentTurn) {
    ok("play is live with an active player after the auto-trump");
  } else {
    fail("match did not proceed after auto-trump", JSON.stringify({ status: after.status }));
  }
  const sysNote = (after.chatMessages ?? []).some(
    (message) => message.playerId === "system" && message.text?.includes("حکم"),
  );
  if (sysNote) ok("system chat note broadcast for the auto-trump");
  else fail("auto-trump chat note missing");

  // the re-armed timer for the first player must fire too
  const turnBefore = after.currentTurn;
  const fired = await waitFor(3 * TURN_TIMEOUT_MS + 1500, async () => {
    const s = await stateOf(roomId, players[0]);
    return (s.currentTurn !== turnBefore || (s.currentTrick ?? []).length > 0) ? s : null;
  });
  if (fired) {
    ok("the post-trump turn timer fired and auto-played a card");
  } else {
    fail("turn timer after auto-trump did not auto-play", JSON.stringify({ turnBefore }));
  }
}

// ---------------------------------------------------------------------------
section("2. automatic card play drives a whole trick by timeout");
{
  const { roomId, players } = matchA;
  const before = await stateOf(roomId, players[0]);
  // 4 AFK players → a full trick (up to 4 timeouts) must complete on its own
  await sleep(4 * TURN_TIMEOUT_MS + 800);
  const after = await stateOf(roomId, players[0]);
  if (after.trick > (before.trick ?? 0)) {
    ok(`trick completed purely by timeouts (${before.trick ?? 0} → ${after.trick})`);
  } else {
    fail("auto-play did not complete a trick", JSON.stringify({ before: before.trick, after: after.trick }));
  }
}

// ---------------------------------------------------------------------------
section("3. timeout-completed hands settle the economy");
const baselineCoins = new Map();
{
  const { roomId, players } = matchA;
  for (const player of players) {
    const profile = await profileOf(player);
    baselineCoins.set(player.playerId, profile?.coins ?? 0);
  }
  // wait for the current hand to end. A full hand is 52 auto-plays at
  // TURN_TIMEOUT_MS cadence, so the deadline must scale with the server's
  // timer config (the old fixed 20s budget only worked when bots were
  // replacing the AFK seats faster than the timeout path).
  // Record the ended hand's number NOW — the next deal happens during the
  // settlement wait below, so a late snapshot would miss it.
  const HAND_WAIT_MS = 60 * (TURN_TIMEOUT_MS + 250) + HAND_BREAK_MS + 2000;
  let handDone = false;
  let endedAtHand = 1;
  for (let i = 0; i < Math.ceil(HAND_WAIT_MS / 500); i++) {
    const state = await stateOf(roomId, players[0]);
    if (state.status === "پایان دست" || state.status === "پایان بازی") {
      handDone = true;
      endedAtHand = state.handNumber ?? 1;
      break;
    }
    await sleep(500);
  }
  if (handDone) ok("hand finished by timeouts alone");
  else fail("hand did not finish within the deadline");

  // settleHand runs async — give it a moment, then every player must have coins
  await sleep(1200);
  let settled = 0;
  for (const player of players) {
    const profile = await profileOf(player);
    if ((profile?.coins ?? 0) > (baselineCoins.get(player.playerId) ?? 0)) settled += 1;
  }
  if (settled === 4) ok("all 4 players received hand settlement coins (40/10)");
  else fail("hand settlement missing for some players", `${settled}/4 credited`);

  // the next hand must auto-deal after the break. The awaiting-trump window is
  // shorter than the turn timeout, so accept any live status once the hand
  // counter has moved past the finished hand.
  let dealt = false;
  for (let i = 0; i < 30; i++) {
    const state = await stateOf(roomId, players[0]);
    if ((state.handNumber ?? 0) > endedAtHand && state.status !== "پایان دست") {
      dealt = true;
      break;
    }
    if (state.status === "پایان بازی") break;
    await sleep(300);
  }
  if (dealt) ok("next hand auto-dealt after the break");
  else if (handDone) fail("next hand did not auto-deal");
}

// ---------------------------------------------------------------------------
section("4. full AFK match settles, and every timer is cleared at game end");
{
  const { roomId, players } = matchA;
  const deadline = Date.now() + MATCH_DEADLINE_MS;
  let state = await stateOf(roomId, players[0]);
  while (state.status !== "پایان بازی" && Date.now() < deadline) {
    await sleep(1000);
    state = await stateOf(roomId, players[0]);
  }
  if (state.status === "پایان بازی" && state.matchWinner) {
    ok(`match finished entirely by turn timeouts (winner: ${state.matchWinner})`);
    const wonByWinner = (state.handsWon?.[state.matchWinner] ?? 0);
    if (wonByWinner >= MAX_HANDS) ok(`winner reached ${MAX_HANDS} won hands (match ended exactly on the win)`);
    else fail("match ended before a team reached the hands-to-win cap", JSON.stringify(state.handsWon));
  } else {
    fail("match did not finish within the deadline", `status=${state.status} hand=${state.handNumber}`);
  }

  // match settlement: winners get 750+, losers get 60+hand coins
  await sleep(1500);
  const coinsAfterMatch = new Map();
  for (const player of players) {
    const profile = await profileOf(player);
    coinsAfterMatch.set(player.playerId, profile?.coins ?? 0);
  }
  const allGrew = players.every(
    (player) => (coinsAfterMatch.get(player.playerId) ?? 0) > (baselineCoins.get(player.playerId) ?? 0),
  );
  if (allGained(baselineCoins, coinsAfterMatch)) ok("every player's balance moved (hand + match settlement)");
  else fail("match settlement did not credit players");

  const stats = await health();
  if (stats.activeTurnTimers === 0 && stats.activeHandTimers === 0) {
    ok("health stats show zero turn/hand timers after game end");
  } else {
    fail("timers left dangling after game end", JSON.stringify(stats).slice(0, 120));
  }

  // zombie check: after several timeout windows, state must not move on its own
  const frozenAt = JSON.stringify({
    status: state.status,
    hand: state.handNumber,
    handsWon: state.handsWon,
    trick: state.trick,
  });
  await sleep(3 * TURN_TIMEOUT_MS + HAND_BREAK_MS + 500);
  const later = await stateOf(roomId, players[0]);
  // The finished-room sweeper (7748df9) collects unwatched "پایان بازی" rooms
  // within ~2s of game end. These AFK players never attach an SSE stream, so a
  // missing table here means the intended collector removed the room — a
  // collected table cannot be mutated by a zombie timer (the sweeper also
  // cancels its timers, asserted above).
  if (!later?.status) {
    ok("finished table was collected by the sweeper — nothing left for a zombie to mutate");
  } else {
    const frozenNow = JSON.stringify({
      status: later.status,
      hand: later.handNumber,
      handsWon: later.handsWon,
      trick: later.trick,
    });
    if (frozenAt === frozenNow) ok("no zombie timer mutated the finished match");
    else fail("state changed after game end — zombie timer", `${frozenAt} → ${frozenNow}`);
  }
}

function allGained(before, after) {
  return [...before.keys()].every((id) => (after.get(id) ?? 0) > (before.get(id) ?? 0));
}

// ---------------------------------------------------------------------------
section("5. admin force-close clears the live timers of a running table");
{
  let matchB;
  try {
    matchB = await makeAfkRoom("ب");
  } catch (error) {
    fail("second room setup", String(error));
    process.exit(1);
  }
  const { roomId, players } = matchB;
  await sleep(TURN_TIMEOUT_MS + 400); // auto-trump fires, play turn timer is armed

  const mid = await health();
  if ((mid.activeTurnTimers ?? 0) >= 1) ok(`live turn timer visible in health stats (${mid.activeTurnTimers})`);
  else fail("expected at least one live turn timer mid-match", JSON.stringify(mid).slice(0, 120));

  const admin = await loginAdmin();
  const close = await api(`/admin/rooms/${roomId}/close`, { method: "POST", token: admin.token });
  if (close.status === 200 && close.data?.closed === true) ok("admin force-closed the running table");
  else fail("force-close failed", `status=${close.status}`);

  const stats = await health();
  // the AFK match above is over (its timers already cleared); the closed
  // table must not leave anything behind either
  if ((stats.activeTurnTimers ?? 0) === 0 && (stats.activeHandTimers ?? 0) === 0) {
    ok("all timers cleared after the force-close");
  } else {
    fail("force-close left timers armed", JSON.stringify(stats).slice(0, 120));
  }

  const gone = await api(`/tables/${roomId}/state`, { token: players[0].token });
  if (gone.status === 404) ok("closed table state is gone (404)");
  else fail("closed table still serves state", `status=${gone.status}`);

  // nothing may resurrect the closed table
  await sleep(2 * TURN_TIMEOUT_MS + HAND_BREAK_MS + 400);
  const stillGone = await api(`/tables/${roomId}/state`, { token: players[0].token });
  if (stillGone.status === 404) ok("no timer resurrected the closed table");
  else fail("closed table came back", `status=${stillGone.status}`);
}

// ---------------------------------------------------------------------------
section("6. emptying the room during the break cancels the pending hand timer");
{
  let matchC;
  try {
    matchC = await makeAfkRoom("ج");
  } catch (error) {
    fail("third room setup", String(error));
    process.exit(1);
  }
  const { roomId, players } = matchC;

  // wait for a hand to end; leaving is legal during the break, so sweep fast
  let handOver = false;
  for (let i = 0; i < 120; i++) {
    const state = await stateOf(roomId, players[0]);
    if (state.status === "پایان دست") {
      handOver = true;
      break;
    }
    if (state.status === "پایان بازی") break;
    await sleep(300);
  }
  if (!handOver) {
    fail("could not catch the hand break for the leave test");
  } else {
    for (const player of players) {
      await api(`/rooms/${roomId}/leave`, { method: "POST", token: player.token });
    }
    const afterLeave = await health();
    const statsNow = await health();
    if ((statsNow.activeTurnTimers ?? 0) === 0 && (statsNow.activeHandTimers ?? 0) === 0) {
      ok("empty room cleared its turn + hand timers");
    } else {
      fail("empty room left timers armed", JSON.stringify(afterLeave).slice(0, 120));
    }
    const gone = await api(`/tables/${roomId}/state`, { token: players[0].token });
    if (gone.status === 404) ok("emptied room and table were removed");
    else fail("emptied room still exists", `status=${gone.status}`);
  }
}

// ---------------------------------------------------------------------------
console.log(`\nTIMER TESTS: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
