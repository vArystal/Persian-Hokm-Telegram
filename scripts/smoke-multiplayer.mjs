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

const API = process.env.HOKM_API ?? "http://localhost:8080";
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "smoke-test-bot-token";

let failures = 0;
const ok = (label) => console.log(`  ✓ ${label}`);
const fail = (label, detail) => {
  failures += 1;
  console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`);
};
async function api(path, { method = "GET", token, body } = {}) {
  const response = await fetch(`${API}/api${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

const loginGuest = async (name) => {
  const res = await api("/auth/guest", { method: "POST", body: { displayName: name } });
  if (res.status !== 200) throw new Error(`guest login failed: ${JSON.stringify(res.data)}`);
  return { token: res.data.token, player: res.data.player, isGuest: res.data.isGuest };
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

console.log("Phase 3 multiplayer smoke test");
console.log(`  API: ${API}`);

// --- 1. unauthenticated access is rejected -------------------------------
{
  const res = await api("/rooms");
  if (res.status === 401) ok("unauthenticated /rooms rejected with 401");
  else fail("unauthenticated /rooms should 401", `got ${res.status}`);
}

// --- 2. guest auth + session validation -----------------------------------
const players = [];
for (const name of ["آمیر", "مریم", "پارسا", "نگار"]) {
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
{
  const res = await api("/profile/me", { token: "AAAA.BBBB" });
  if (res.status === 401) ok("forged token rejected");
  else fail("forged token should 401", `got ${res.status}`);
}

// --- 4. Telegram initData validation (only meaningful when the server was
//        started with the same TELEGRAM_BOT_TOKEN) -------------------------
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

// --- 5. room lifecycle: create, join, ready, start ------------------------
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
const myState = async (player) => (await api(`/tables/${roomId}/state`, { token: player.token })).data;
{
  const state = await myState(host);
  const checks = [
    ["hand has 13 cards", state.hand?.length === 13],
    ["you is set", state.you === host.player.id],
    ["awaitingTrump is true", state.awaitingTrump === true],
    ["all four seats present", state.players?.length === 4],
    ["handCounts redacted", state.handCounts?.every((h) => h.count === 13)],
    ["opponent hands hidden", !("hands" in state)],
  ];
  for (const [label, passed] of checks) passed ? ok(label) : fail(label, JSON.stringify(state).slice(0, 200));
}

// --- 7. trump: wrong player rejected, hakem accepted -------------------------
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
  } else {
    fail("trump declaration", JSON.stringify(good.data).slice(0, 200));
  }
}

// --- 8. play the full hand ----------------------------------------------------
const RANK_VALUES = { "۲": 2, "۳": 3, "۴": 4, "۵": 5, "۶": 6, "۷": 7, "۸": 8, "۹": 9, "۱۰": 10, "سرباز": 11, "بی‌بی": 12, "شاه": 13, "آس": 14 };
const byId = Object.fromEntries(players.map((p) => [p.player.id, p]));
let tricks = 0;
let playedCards = 0;
{
  let state = await myState(host);
  let guard = 0;
  while (state.status === "در جریان" && guard++ < 80) {
    const turnId = state.currentTurn;
    const actor = byId[turnId];
    if (!actor) {
      fail("turn belongs to unknown player", turnId);
      break;
    }
    // validate out-of-turn play is rejected once
    if (playedCards === 0) {
      const notMyTurn = await api(`/tables/${roomId}/play`, {
        method: "POST",
        token: players.find((p) => p.player.id !== turnId).token,
        body: { cardId: (await myState(players.find((p) => p.player.id !== turnId))).hand[0].id },
      });
      if (notMyTurn.status === 400) ok("out-of-turn play rejected");
      else fail("out-of-turn play should 400", `got ${notMyTurn.status}`);
    }
    const actorState = await myState(actor);
    if (!actorState || actorState.currentTurn !== turnId) {
      state = actorState ?? state;
      continue;
    }
    const ledSuit = actorState.ledSuit;
    const hand = actorState.hand ?? [];
    const legal = ledSuit && hand.some((card) => card.suit === ledSuit)
      ? hand.filter((card) => card.suit === ledSuit)
      : hand;
    const res = await api(`/tables/${roomId}/play`, {
      method: "POST",
      token: actor.token,
      body: { cardId: legal[0].id },
    });
    if (res.status !== 200) {
      fail(`play by ${actor.name}`, JSON.stringify(res.data));
      break;
    }
    playedCards += 1;
    if (res.data.trick !== state.trick) tricks = res.data.trick;
    state = res.data;
  }
  if (state.status === "پایان دست" && state.winners) {
    ok(`hand finished after ${playedCards} plays · winner: team ${state.winners} · blue ${state.teamScores.blue} / red ${state.teamScores.red}`);
    const totalTricks = state.teamScores.blue + state.teamScores.red;
    if (totalTricks >= 7) ok(`score arithmetic sane (${totalTricks} tricks counted)`);
    else fail("score arithmetic", `only ${totalTricks} tricks`);
  } else {
    fail("hand did not finish", `status ${state.status}`);
  }
}

// --- 9. rewards after the hand ------------------------------------------------
{
  const me = await api("/profile/me", { token: host.token });
  const base = host.player;
  if (me.data.coins > base.coins || me.data.xp > base.xp) {
    ok(`progression applied (coins ${base.coins} → ${me.data.coins}, xp ${base.xp} → ${me.data.xp})`);
  } else {
    fail("progression after match", JSON.stringify(me.data));
  }
}

// --- 10. rematch ------------------------------------------------------------------
{
  const res = await api(`/tables/${roomId}/rematch`, { method: "POST", token: others[0].token });
  if (res.status === 200 && res.data.awaitingTrump && res.data.hand?.length === 13 && res.data.teamScores.blue === 0) {
    ok("rematch redeals a fresh hand");
  } else {
    fail("rematch", JSON.stringify(res.data).slice(0, 200));
  }
}

// --- 11. leave + room cleanup -------------------------------------------------------
{
  // finish the rematched hand quickly by having everyone play out (status must finish before leave)
  let state = (await api(`/tables/${roomId}/state`, { token: host.token })).data;
  if (state.awaitingTrump && state.hakemId) {
    const hakem = byId[state.hakemId];
    const res = await api(`/tables/${roomId}/trump`, { method: "POST", token: hakem.token, body: { suit: "خشت" } });
    if (res.status === 200) state = res.data;
  }
  let guard = 0;
  while (state.status !== "پایان دست" && guard++ < 60) {
    const actor = byId[state.currentTurn];
    const actorState = (await api(`/tables/${roomId}/state`, { token: actor.token })).data;
    if (!actorState) break;
    const ledSuit = actorState.ledSuit;
    const hand = actorState.hand ?? [];
    const legal = ledSuit && hand.some((card) => card.suit === ledSuit)
      ? hand.filter((card) => card.suit === ledSuit)
      : hand;
    if (legal.length === 0) break;
    const res = await api(`/tables/${roomId}/play`, { method: "POST", token: actor.token, body: { cardId: legal[0].id } });
    if (res.status !== 200) break;
    state = res.data;
  }
  for (const player of players) {
    const res = await api(`/rooms/${roomId}/leave`, { method: "POST", token: player.token });
    if (res.status !== 200) fail(`leave for ${player.name}`, JSON.stringify(res.data));
  }
  const list = await api("/rooms", { token: host.token });
  if (!list.data.some((room) => room.id === roomId)) ok("room cleaned up after everyone left");
  else fail("room should be deleted when empty");
}

// --- 12. quick-match queue spins up an auto-started table ---------------------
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
    if (state.status === 200 && state.data.hand?.length === 13 && state.data.awaitingTrump === true) {
      ok("quick-match table auto-dealt a hand");
    } else {
      fail("quick-match table state", JSON.stringify(state.data).slice(0, 200));
    }
  }
}

// --- 13. spectating: live tables list + redacted spectator view ----------------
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
  if (specRematch.status === 403) ok("spectator rematch rejected");
  else fail("spectator rematch should 403", `got ${specRematch.status}`);
}

// --- 14. table chat: broadcast + validation + rate limit ------------------------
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

// --- 15. cleanup: finish quick-match hand and leave -----------------------------
if (quickRoomId) {
  const qById = Object.fromEntries(queuePlayers.map((p) => [p.player.id, p]));
  let state = (await api(`/tables/${quickRoomId}/state`, { token: queuePlayers[0].token })).data;
  if (state.awaitingTrump && state.hakemId) {
    const hakem = qById[state.hakemId];
    const res = await api(`/tables/${quickRoomId}/trump`, { method: "POST", token: hakem.token, body: { suit: "گشنیز" } });
    if (res.status === 200) state = res.data;
  }
  let guard = 0;
  while (state.status !== "پایان دست" && guard++ < 80) {
    const actor = qById[state.currentTurn];
    if (!actor) break;
    const actorState = (await api(`/tables/${quickRoomId}/state`, { token: actor.token })).data;
    const ledSuit = actorState.ledSuit;
    const hand = actorState.hand ?? [];
    const legal = ledSuit && hand.some((card) => card.suit === ledSuit)
      ? hand.filter((card) => card.suit === ledSuit)
      : hand;
    if (legal.length === 0) break;
    const res = await api(`/tables/${quickRoomId}/play`, { method: "POST", token: actor.token, body: { cardId: legal[0].id } });
    if (res.status !== 200) break;
    state = res.data;
  }
  for (const player of queuePlayers) {
    await api(`/rooms/${quickRoomId}/leave`, { method: "POST", token: player.token });
  }
  const list = await api("/rooms", { token: host.token });
  if (!list.data.some((room) => room.id === quickRoomId)) ok("quick-match room cleaned up after everyone left");
  else fail("quick-match room should be deleted when empty");
}

// --- 16. daily rewards: claim, same-day idempotence, streak day progression ------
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

console.log(failures === 0 ? "\nALL CHECKS PASSED ✅" : `\n${failures} CHECK(S) FAILED ❌`);
process.exit(failures === 0 ? 0 : 1);
