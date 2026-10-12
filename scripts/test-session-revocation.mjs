/** Finding #6: session revocation via sessionVersion.
 * Runs against a LOCAL test server booted on a fresh migrated DB:
 *   DATABASE_URL=... PORT=8091 RATE_LIMIT_PROFILE=test TELEGRAM_BOT_MODE=off ADMIN_IDS=777
 * Never run against production — this mints guest accounts and uses the admin API.
 */
import { createHmac } from "node:crypto";
import { execSync } from "node:child_process";

const base = process.env.HOKM_API ?? "http://localhost:8091";
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base)) throw new Error("Local test server only");

async function api(path, token, method = "GET", body) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

// Admin token (tg id 777 must be in ADMIN_IDS) — same mint as smoke-shop-hakem.
const run = String(Date.now() % 100000);
const params = new URLSearchParams({
  auth_date: String(Math.floor(Date.now() / 1000)),
  query_id: `test-${run}`,
  user: JSON.stringify({ id: 777, first_name: "مدیر تست" }),
});
const key = createHmac("sha256", process.env.TELEGRAM_BOT_TOKEN ?? "12345:LOCAL_TEST_ONLY").update("WebAppData").digest();
params.set("hash", createHmac("sha256", key).update([...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n")).digest("hex"));
const admin = (await api("/auth/telegram", null, "POST", { initData: params.toString() })).data.token;

const results = [];
const check = (name, ok) => { results.push([name, ok]); if (!ok) console.error(`FAIL: ${name}`); };

// 1. login works, token valid
const login = await api("/auth/guest", null, "POST", { displayName: `پیمان لغو${run}` });
check("guest login 200", login.status === 200);
const token = login.data.token;
const playerId = login.data.player.id;
const before = await api("/profile/me", token);
check("token valid before logout", before.status === 200);

// 2. logout revokes the same token on its next request
const logout = await api("/auth/logout", token, "POST");
check("logout ok", logout.status === 200 && logout.data.ok === true);
const after = await api("/profile/me", token);
check("old token rejected after logout", after.status === 401);
const after2 = await api("/auth/heartbeat", token, "POST");
check("rejection is account-wide (heartbeat too)", after2.status === 401);

// 3. fresh login works after the bump
const relogin = await api("/auth/guest", null, "POST", { displayName: `پیمان لغو۲${run}` });
check("fresh login after logout works", relogin.status === 200);

// 4. ban revokes; unban does NOT bump (token keeps working again)
const victim = await api("/auth/guest", null, "POST", { displayName: `پیمان لغو۳${run}` });
const victimToken = victim.data.token;
const victimId = victim.data.player.id;
check("victim pre-ban token valid", (await api("/profile/me", victimToken)).status === 200);
const ban = await api(`/admin/players/${victimId}/ban`, admin, "POST");
check("ban applied", ban.status === 200);
const duringBan = await api("/profile/me", victimToken);
check("banned player rejected", duringBan.status === 403 || duringBan.status === 401);
const unban = await api(`/admin/players/${victimId}/unban`, admin, "POST");
check("unban applied", unban.status === 200);
// The pre-ban token stays revoked (the ban bumped it) — but unban must NOT
// bump again: the row stays at the ban's version, so future logins work.
const victimVer = execSync(
  `PGPASSWORD=hokm psql -h localhost -U hokm -d hokm -tAc "SELECT session_version FROM player_profiles WHERE id='${victimId}'"`,
  { encoding: "utf8" },
).trim();
check("unban did not bump (row still at ban version 1)", victimVer === "1");

// 5. the bump is really persisted on the profile row
const ver = execSync(
  `PGPASSWORD=hokm psql -h localhost -U hokm -d hokm -tAc "SELECT session_version FROM player_profiles WHERE id='${playerId}'"`,
  { encoding: "utf8" },
).trim();
check("session_version persisted as 1 after logout", ver === "1");

const failed = results.filter(([, ok]) => !ok);
console.log(`session-revocation: ${results.length - failed.length}/${results.length} checks ${failed.length ? "FAILED" : "PASS"}`);
process.exit(failed.length ? 1 : 0);
