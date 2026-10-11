/**
 * OPT-7 (UX-004) — achievement toast Playwright probe.
 *
 * Against the built SPA served by a local api-server (self-contained, own
 * port 8092 — same pattern as scripts/ui-system-smoke.mjs).
 *
 * GOTCHA (found 2026-10-11): progression.ts notificationsFor() hydrates a
 * player's feed from the DB ONCE per server process and then serves the
 * in-memory notificationCache — direct DB inserts after hydration are
 * invisible. In production every write goes through the same process's
 * notify(), so the cache is coherent; a test that seeds via psql MUST do it
 * BEFORE the browser's first /api/notifications fetch. All three
 * notifications are therefore seeded before page load; the toast queue shows
 * them one at a time.
 *
 * Asserts:
 *   1. toast 1 appears, cue plays (AudioContext stubbed — sfx is never
 *      audible in CI), eyebrow/title/reward render via i18n + catalog join
 *   2. 4s auto-dismiss
 *   3. toast 2 → tap dismiss
 *   4. toast 3 shows while SFX is muted and no cue plays
 *   5. refresh does NOT re-fire; hokm.ach.seen holds ACHIEVEMENT ids
 *
 * Needs the web bundle built (pnpm --filter ./artifacts/hokm-arena run build)
 * and local postgres up. Uses the npx-cached playwright install.
 *
 *   node scripts/achievement-toast-probe.mjs
 */
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";

const PORT = 8092;
const API = `http://localhost:${PORT}`;
const DB_URL = process.env.HOKM_TEST_DATABASE_URL ?? "postgres://hokm:hokm@localhost:5432/hokm";
const PLAYWRIGHT_PATH = "/root/.npm/_npx/e41f203b7505f1fb/node_modules/playwright";
const SPA = new URL("../artifacts/hokm-arena/dist/public/index.html", import.meta.url).pathname;

let failed = 0;
const check = (label, condition, extra = "") => {
  console.log(`  ${condition ? "✓" : "✗"} ${label}${condition ? "" : ` — ${extra}`}`);
  if (!condition) failed += 1;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!fs.existsSync(SPA)) {
  console.error(`web bundle missing at ${SPA} — run: pnpm --filter ./artifacts/hokm-arena run build`);
  process.exit(2);
}

// --- boot the api-server (serves the SPA + API on one port) -----------------
const logPath = "/tmp/opt7-toast-server.log";
const log = fs.openSync(logPath, "w");
let server = spawn("node", ["--enable-source-maps", "artifacts/api-server/dist/index.mjs"], {
  env: { ...process.env, DATABASE_URL: DB_URL, PORT: String(PORT), RATE_LIMIT_PROFILE: "test", TELEGRAM_BOT_MODE: "off", NODE_ENV: "development" },
  stdio: ["ignore", log, log],
});
const failFast = async (msg) => {
  server.kill("SIGTERM");
  throw new Error(msg);
};
for (let i = 0; i < 60; i += 1) {
  try {
    const res = await fetch(`${API}/api/health/stats`);
    if (res.ok) {
      const logText = fs.readFileSync(logPath, "utf8");
      if (logText.includes("FATAL: database is unreachable")) {
        await failFast("server booted IN-MEMORY — check DB_URL");
      }
      if (!logText.includes("Database persistence enabled")) {
        await failFast("server did not report DB persistence — check postgres");
      }
      break;
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("IN-MEMORY")) throw err;
  }
  await sleep(500);
  if (i === 59) await failFast(`server did not come up — see ${logPath}`);
}

// --- mint a guest session + pick catalog defs to "unlock" -------------------
const GUEST = "کاوه آزمون سیزدهم";
const login = await fetch(`${API}/api/auth/guest`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ displayName: GUEST }),
});
if (login.status !== 200) await failFast(`guest login failed: ${login.status}`);
const token = (await login.json()).token;
const authHeaders = { authorization: `Bearer ${token}` };

const profileRes = await fetch(`${API}/api/profile/me`, { headers: authHeaders });
if (profileRes.status !== 200) await failFast(`profile fetch failed: ${profileRes.status}`);
const profile = await profileRes.json();
const playerId = profile.id;

const catalogRes = await fetch(`${API}/api/profile/achievements`, { headers: authHeaders });
if (catalogRes.status !== 200) await failFast(`achievements catalog fetch failed: ${catalogRes.status}`);
const catalog = await catalogRes.json();
const defs = catalog.slice(0, 3);
if (defs.length < 3) await failFast(`catalog too small: ${defs.length}`);

// --- seed all notifications BEFORE the browser's first query hydrates ------
// (exact wire format progression.ts notify() writes)
for (const [i, def] of defs.entries()) {
  const sql = `INSERT INTO player_notifications (id, player_id, type, title, body, created_at, read_at)
    VALUES ('opt7-probe-${i}-${Date.now()}', '${playerId}', 'achievement',
      $seq$دستاورد باز شد: ${def.title}$seq$,
      $seq$${def.description} · +${def.rewardCoins} سکه$seq$,
      now() - interval '1 minute' * ${i}, NULL);`;
  fs.writeFileSync("tmp/opt7-seed.sql", sql);
  execFileSync("psql", ["-h", "localhost", "-U", "hokm", "-d", "hokm", "-v", "ON_ERROR_STOP=1", "-f", "tmp/opt7-seed.sql"], {
    env: { ...process.env, PGPASSWORD: "hokm" },
  });
}

const { chromium } = await import(`${PLAYWRIGHT_PATH}/index.mjs`);
const browser = await chromium.launch();
const context = await browser.newContext();
await context.addInitScript(([t]) => {
  localStorage.setItem("hokm_session_token", t);
  localStorage.setItem("hokm_onboarded_v2", "1");
  // Stub AudioContext: sfx.play('achievement') creates the context from the
  // stub; every oscillator.start() is recorded — "cue plays, mocked".
  class FakeAudioContext {
    constructor() { this.currentTime = 0; this.state = "running"; this.destination = {}; }
    resume() { return Promise.resolve(); }
    createOscillator() {
      return {
        type: "", frequency: { value: 0 },
        connect() { return this; },
        start() { (window.__sfx_events ??= []).push("tone"); },
        stop() {},
      };
    }
    createGain() {
      return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() { return this; } };
    }
  }
  window.AudioContext = FakeAudioContext;
}, [token]);
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(String(error)));

console.log("OPT-7 achievement toast probe\n");

// --- 1. first toast appears from the queue on initial data ------------------
await page.goto(`${API}/`, { waitUntil: "networkidle" });
await page.getByTestId("shell-weekday").waitFor({ timeout: 10_000 });
const toast = page.getByTestId("achievement-toast");
const appeared = await toast.waitFor({ timeout: 10_000 }).then(() => true).catch(() => false);
check("toast appears after achievements arrive (first of 3 queued)", appeared);
if (appeared) {
  const text = (await toast.textContent()) ?? "";
  check("toast eyebrow is the fa i18n key value", text.includes("دستاورد باز شد"), text.slice(0, 60));
  check(`toast shows the achievement title («${defs[0].title}»)`, text.includes(defs[0].title));
  const expectedReward = `+${new Intl.NumberFormat("fa-IR").format(defs[0].rewardCoins)} سکه`;
  check(`toast shows the reward («${expectedReward}»)`, text.includes(expectedReward), text.slice(0, 120));
}
const cueCount = await page.evaluate(() => (window.__sfx_events ?? []).length);
check("SFX cue played (mocked AudioContext recorded tones)", cueCount > 0, `events=${cueCount}`);

// --- 2. auto-dismiss after 4s ----------------------------------------------
await sleep(4500);
const afterAuto = (await toast.textContent().catch(() => "")) ?? "";
check(
  "toast auto-dismisses after 4s and the queue advances to «${defs[1].title}»",
  afterAuto.includes(defs[1].title),
  afterAuto.slice(0, 80),
);

// --- 3. second toast from the queue → tap dismiss ---------------------------
const second = await toast.waitFor({ timeout: 6_000 }).then(() => true).catch(() => false);
check("next queued achievement shows a toast", second);
if (!second) await failFast("queue stalled — aborting");
{
  const t2 = (await toast.textContent()) ?? "";
  check(`second toast is «${defs[1].title}»`, t2.includes(defs[1].title), t2.slice(0, 80));
  // let toast 2's own cue land, THEN mute — otherwise the mute races the cue
  await sleep(400);
  const cueBase = await page.evaluate(() => (window.__sfx_events ?? []).length);
  check("second toast also played a cue", cueBase > cueCount, `events went ${cueCount} → ${cueBase}`);
  await page.evaluate(() => localStorage.setItem("hokm.sfx.enabled", "off"));
  await page.getByTestId("button-achievement-toast").click();
  await sleep(400);
  const afterTap = (await toast.textContent().catch(() => "")) ?? "";
  check("tap dismisses the toast early and «${defs[2].title}» follows", afterTap.includes(defs[2].title), afterTap.slice(0, 80));

  // --- 4. third toast while SFX muted: shows, but no cue --------------------
  const third = await toast.waitFor({ timeout: 6_000 }).then(() => true).catch(() => false);
  check("third achievement still shows a toast while muted", third);
  const cueAfter = await page.evaluate(() => (window.__sfx_events ?? []).length);
  check("no cue is played while SFX is muted", cueAfter === cueBase, `events went ${cueBase} → ${cueAfter}`);
}

// --- 5. refresh does not re-fire; tracking uses ACHIEVEMENT ids -------------
const seen = await page.evaluate(() => JSON.parse(localStorage.getItem("hokm.ach.seen") ?? "[]"));
check(
  "hokm.ach.seen holds the ACHIEVEMENT ids (catalog join, not the notif fallback)",
  seen.includes(defs[0].id) && seen.includes(defs[1].id) && seen.includes(defs[2].id),
  JSON.stringify(seen),
);
await page.reload({ waitUntil: "networkidle" });
await page.getByTestId("shell-weekday").waitFor({ timeout: 10_000 });
await sleep(2500);
check("refresh does NOT re-fire the toast", !(await toast.isVisible().catch(() => false)));

check("no page errors during the whole probe", pageErrors.length === 0, pageErrors.join(" | "));

await browser.close();
server.kill("SIGTERM");
await sleep(500);
console.log(failed === 0 ? "\nOPT-7 TOAST PROBE: ALL PASSED ✅" : `\nOPT-7 TOAST PROBE: ${failed} FAILED ❌`);
process.exit(failed === 0 ? 0 : 1);
