#!/usr/bin/env node
/**
 * ADMIN SMOKE TEST — requires Telegram configuration.
 *
 * This suite is separate from smoke-multiplayer.mjs on purpose: it only makes
 * sense when the server was started with the SAME TELEGRAM_BOT_TOKEN as this
 * script (from the secret store) and with ADMIN_IDS set. It refuses to run
 * otherwise.
 *
 * Verifies, against a running API server:
 *   1. Telegram Mini App initData authentication (HMAC validation, both
 *      positive and negative cases).
 *   2. The complete admin flow: login → list reports → resolve report →
 *      grant coins/gems → ban → banned access rejected → unban → close
 *      room → audit logs.
 *
 * Configuration (all read from the environment — in this workspace they come
 * from the encrypted secret store, .agents/.env):
 *   HOKM_API              API base URL      (default http://localhost:8080)
 *   TELEGRAM_BOT_TOKEN    bot token used to sign/validate initData
 *   ADMIN_IDS             comma-separated Telegram ids allowed to admin
 *
 * Run:  node scripts/smoke-admin.mjs
 */

import { createHmac } from "node:crypto";

const API = process.env.HOKM_API ?? "http://localhost:8080";
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "";
const ADMIN_IDS = (process.env.ADMIN_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);

let passed = 0;
let failed = 0;
const ok = (msg) => { passed += 1; console.log(`  ✓ ${msg}`); };
const fail = (msg, detail = "") => { failed += 1; console.log(`  ✗ ${msg}${detail ? ` — ${detail}` : ""}`); };

/** Build a Telegram WebApp initData string signed with the bot token. */
function forgeInitData(user, botToken, authDate = Math.floor(Date.now() / 1000)) {
  const params = new URLSearchParams();
  params.set("auth_date", String(authDate));
  params.set("query_id", `AAH-test-${user.id}`);
  params.set("user", JSON.stringify(user));
  const pairs = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort();
  const secret = createHmac("sha256", botToken).update("WebAppData").digest();
  const hash = createHmac("sha256", secret).update(pairs.join("\n")).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

async function api(path, { method = "GET", token, body } = {}) {
  const res = await fetch(`${API}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch { /* no body */ }
  return { status: res.status, data };
}

// ---------------------------------------------------------------------------
console.log(`Admin smoke test (Telegram-configured) — ${API}`);
console.log(`  · secrets: TELEGRAM_BOT_TOKEN=${BOT_TOKEN ? "set" : "MISSING"}, ADMIN_IDS=${ADMIN_IDS.join(",") || "MISSING"}\n`);

if (!BOT_TOKEN || ADMIN_IDS.length === 0) {
  console.error("");
  console.error("REFUSED: this admin smoke test requires Telegram configuration.");
  console.error("  · export TELEGRAM_BOT_TOKEN=<bot token from @BotFather>");
  console.error("  · export ADMIN_IDS=<comma-separated admin Telegram ids>");
  console.error("  · start the API server with the SAME values, then rerun.");
  fail("secrets configured", "TELEGRAM_BOT_TOKEN and ADMIN_IDS must be set (secret store)");
  process.exit(1);
}
const adminTelegramId = Number(ADMIN_IDS[0]);

// --- 1. initData authentication -------------------------------------------------
console.log("1. Telegram Mini App initData authentication");
const adminUser = { id: adminTelegramId, first_name: "امیر", username: "amir_admin", language_code: "fa" };
let adminSession = null;
{
  // Positive: a correctly signed payload logs the admin in.
  const good = await api("/auth/telegram", {
    method: "POST",
    body: { initData: forgeInitData(adminUser, BOT_TOKEN) },
  });
  if (good.status === 200 && good.data?.token && good.data?.player?.id === `tg-${adminTelegramId}`) {
    ok(`initData accepted — admin session issued for tg-${adminTelegramId}`);
  } else {
    fail("initData login", JSON.stringify(good.data).slice(0, 200));
    process.exit(1);
  }
  adminSession = { token: good.data.token, player: good.data.player };

  // Negative: tampered hash.
  let bad = forgeInitData(adminUser, BOT_TOKEN);
  bad = bad.replace(/hash=[0-9a-f]{4}/, "hash=deadbeef");
  const tampered = await api("/auth/telegram", { method: "POST", body: { initData: bad } });
  if (tampered.status === 401) ok("tampered initData hash rejected (401)");
  else fail("tampered hash should 401", `got ${tampered.status}`);

  // Negative: signed for a DIFFERENT bot token (signature mismatch).
  const wrongBot = forgeInitData(adminUser, "123456:wrong-bot-token");
  const wrong = await api("/auth/telegram", { method: "POST", body: { initData: wrongBot } });
  if (wrong.status === 401) ok("initData signed with a different bot token rejected (401)");
  else fail("wrong-token signature should 401", `got ${wrong.status}`);

  // Negative: stale auth_date (older than the 48h window).
  const staleDate = Math.floor(Date.now() / 1000) - 60 * 60 * 49;
  const stale = await api("/auth/telegram", {
    method: "POST",
    body: { initData: forgeInitData(adminUser, BOT_TOKEN, staleDate) },
  });
  if (stale.status === 401) ok("expired initData (auth_date > 48h) rejected (401)");
  else fail("expired initData should 401", `got ${stale.status}`);

  // Admin session works and resolves.
  const me = await api("/auth/me", { token: adminSession.token });
  const meId = me.data?.player?.id ?? me.data?.id;
  if (me.status === 200 && meId === `tg-${adminTelegramId}`) ok("admin session resolves /auth/me");
  else fail("admin /auth/me", `got ${me.status}`);
}

// --- 2. Non-admin is locked out of admin routes --------------------------------
console.log("\n2. Admin routes reject non-admins");
const victimGuest = (await api("/auth/guest", { method: "POST", body: { displayName: "قربانی تست" } })).data;
const bystanderGuest = (await api("/auth/guest", { method: "POST", body: { displayName: "تماشاچی تست" } })).data;
{
  const res = await api("/admin/reports", { token: bystanderGuest.token });
  if (res.status === 403) ok("guest (non-admin) denied on GET /admin/reports (403)");
  else fail("non-admin should 403", `got ${res.status}`);
}

// --- 3. Reports: file, list, resolve ---------------------------------------------
console.log("\n3. Reports — file, list, resolve");
let reportId;
let victimRoomId;
{
  const room = await api("/rooms", { method: "POST", token: victimGuest.token, body: { name: "میز پذیرش فاز ۱۰", mode: "کلاسیک ۲ در برابر ۲", stake: 50 } });
  if (room.status !== 201 && room.status !== 200) fail("victim room creation", JSON.stringify(room.data));
  else ok(`victim created room ${room.data?.code ?? room.data?.id}`);
  victimRoomId = room.data?.id;

  const filed = await api("/reports", {
    method: "POST",
    token: victimGuest.token,
    body: { targetType: "room", targetId: victimRoomId, reason: "spam", note: "گزارش تست فاز ۱۰" },
  });
  if (filed.status === 200 && filed.data?.id) { reportId = filed.data.id; ok(`report filed (${reportId})`); }
  else fail("report filing", JSON.stringify(filed.data).slice(0, 200));

  const list = await api("/admin/reports", { token: adminSession.token });
  const mine = (list.data ?? []).find((r) => r.id === reportId);
  if (list.status === 200 && mine && mine.status !== "resolved") ok("admin lists the report (unresolved)");
  else fail("admin report listing", JSON.stringify(list.data ?? {}).slice(0, 200));

  const resolved = await api(`/admin/reports/${reportId}/resolve`, {
    method: "POST",
    token: adminSession.token,
    body: { resolution: "بررسی شد — بسته شد" },
  });
  if (resolved.status === 200 && resolved.data?.status === "resolved") ok("admin resolves the report");
  else fail("report resolve", JSON.stringify(resolved.data).slice(0, 200));
}

// --- 4. Grant coins & gems -------------------------------------------------------
console.log("\n4. Grant currency");
{
  const before = victimGuest.player;
  const grant = await api(`/admin/players/${victimGuest.player.id}/grant`, {
    method: "POST",
    token: adminSession.token,
    body: { coins: 250, gems: 3, reason: "پاداش تست فاز ۱۰" },
  });
  if (grant.status === 200 && grant.data?.coins === before.coins + 250 && grant.data?.gems === before.gems + 3) {
    ok(`grant applied exactly (coins ${before.coins}→${grant.data.coins}, gems ${before.gems}→${grant.data.gems})`);
  } else fail("grant currency", JSON.stringify(grant.data).slice(0, 200));
}

// --- 5. Ban → rejected access → unban ---------------------------------------------
console.log("\n5. Ban, banned access rejection, unban");
{
  const ban = await api(`/admin/players/${victimGuest.player.id}/ban`, {
    method: "POST",
    token: adminSession.token,
    body: { reason: "تست مسدودسازی فاز ۱۰" },
  });
  if (ban.status === 200 && ban.data?.banned === true) ok("admin bans the player");
  else fail("ban", JSON.stringify(ban.data).slice(0, 200));

  const denied = await api("/profile/me", { token: victimGuest.token });
  if (denied.status === 403) ok("banned player's session rejected with 403");
  else fail("banned access should 403", `got ${denied.status}`);

  const relogin = await api("/auth/telegram", {
    method: "POST",
    body: { initData: forgeInitData({ id: 999000111, first_name: "Imposter" }, BOT_TOKEN) },
  });
  if (relogin.status === 200) ok("fresh Telegram user can still log in (ban is per-player)");
  else fail("fresh user login", `got ${relogin.status}`);

  const unban = await api(`/admin/players/${victimGuest.player.id}/unban`, {
    method: "POST",
    token: adminSession.token,
  });
  if (unban.status === 200 && unban.data?.banned === false) ok("admin unbans the player");
  else fail("unban", JSON.stringify(unban.data).slice(0, 200));

  const restored = await api("/profile/me", { token: victimGuest.token });
  if (restored.status === 200) ok("unbanned player's access is restored (200)");
  else fail("access after unban", `got ${restored.status}`);
}

// --- 6. Close room ---------------------------------------------------------------
console.log("\n6. Admin closes a room");
{
  const closed = await api(`/admin/rooms/${victimRoomId}/close`, {
    method: "POST",
    token: adminSession.token,
  });
  if (closed.status === 200 && closed.data?.closed === true) ok("admin closes the victim's room");
  else fail("room close", JSON.stringify(closed.data).slice(0, 200));

  const lobby = await api("/rooms", { token: bystanderGuest.token });
  if (!(lobby.data ?? []).some((r) => r.id === victimRoomId)) ok("closed room gone from the lobby");
  else fail("closed room still listed");
}

// --- 7. Audit trail --------------------------------------------------------------
console.log("\n7. Audit logs");
{
  const audit = await api("/admin/audit", { token: adminSession.token });
  const entries = audit.data ?? [];
  const kinds = new Map(entries.map((e) => [e.action, e]));
  const expected = ["report.resolve", "player.grant", "player.ban", "player.unban", "room.close"];
  for (const action of expected) {
    if (kinds.has(action)) ok(`audit log records ${action}`);
    else fail(`audit log missing ${action}`);
  }
  const grantEntry = entries.find((e) => e.action === "player.grant" && e.targetId === victimGuest.player.id);
  if (grantEntry && grantEntry.actorId === `tg-${adminTelegramId}` && grantEntry.targetId === victimGuest.player.id) {
    ok("audit entries name the admin actor and the target player");
  } else fail("audit actor/target", JSON.stringify(grantEntry ?? {}).slice(0, 200));
}

console.log(`\n===== ADMIN SMOKE SUMMARY =====`);
console.log(`  checks passed: ${passed}`);
console.log(`  checks failed: ${failed}`);
console.log(failed === 0 ? "  RESULT: ALL CHECKS PASSED ✅" : "  RESULT: FAILED ❌");
process.exit(failed === 0 ? 0 : 1);
