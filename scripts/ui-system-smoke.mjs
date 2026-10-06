/**
 * UI-1 smoke — Shell fixes + ui-system sanity, run against the built SPA
 * served by the api-server (same static path as production).
 *
 * Asserts:
 *   1. Shell weekday is dynamic and matches the Tehran fa-IR calendar today
 *      (BUG-UI-001) — never the hardcoded «چهارشنبه».
 *   2. The help button works on screens that omit onFeedback (BUG-UI-002):
 *      /rankings and /replay/:id both show the built-in default toast and
 *      nothing crashes.
 *
 * Needs the web bundle built (pnpm --filter ./artifacts/hokm-arena run build)
 * and local postgres up. Uses the npx-cached playwright install.
 *
 *   node scripts/ui-system-smoke.mjs
 */
import { spawn } from "node:child_process";
import fs from "node:fs";

const PORT = 8091;
const API = `http://localhost:${PORT}`;
// GOTCHA (REM-010): never inherit process.env.DATABASE_URL (platform 'base'
// host boots the server in-memory). Dedicated override or the local URL.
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
const logPath = "/tmp/ui-system-smoke-server.log";
const log = fs.openSync(logPath, "w");
let server = spawn("node", ["--enable-source-maps", "artifacts/api-server/dist/index.mjs"], {
  env: { ...process.env, DATABASE_URL: DB_URL, PORT: String(PORT), RATE_LIMIT_PROFILE: "test", TELEGRAM_BOT_MODE: "off", NODE_ENV: "development" },
  stdio: ["ignore", log, log],
});
for (let i = 0; i < 60; i += 1) {
  try {
    const res = await fetch(`${API}/api/health/stats`);
    if (res.ok) {
      if (fs.readFileSync(logPath, "utf8").includes("FATAL: database is unreachable")) {
        throw new Error("server booted IN-MEMORY — check DB_URL");
      }
      break;
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("IN-MEMORY")) throw err;
  }
  await sleep(500);
  if (i === 59) throw new Error(`server did not come up — see ${logPath}`);
}

// --- mint a guest session -----------------------------------------------------
const login = await fetch(`${API}/api/auth/guest`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ displayName: "کاربر دودانسی" }),
});
if (login.status !== 200) throw new Error(`guest login failed: ${login.status}`);
const token = (await login.json()).token;

const { chromium } = await import(`${PLAYWRIGHT_PATH}/index.mjs`);
const browser = await chromium.launch();
const context = await browser.newContext();
// REM-001 gotcha: BOTH keys are required or the onboarding gate intercepts.
await context.addInitScript(([t]) => {
  localStorage.setItem("hokm_session_token", t);
  localStorage.setItem("hokm_onboarded_v2", "1");
}, [token]);
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(String(error)));
await page.addInitScript(([t]) => {
  localStorage.setItem("hokm_session_token", t);
  localStorage.setItem("hokm_onboarded_v2", "1");
}, [token]);

console.log("UI-1 smoke — Shell fixes\n");

// 1. dynamic weekday on the home shell
await page.goto(`${API}/`, { waitUntil: "networkidle" });
const weekdayEl = page.getByTestId("shell-weekday");
await weekdayEl.waitFor({ timeout: 10_000 });
const rendered = (await weekdayEl.textContent())?.trim() ?? "";
const expectedWeekday = new Intl.DateTimeFormat("fa-IR", { timeZone: "Asia/Tehran", weekday: "long" }).format(new Date());
const expected = `${expectedWeekday}، شبِ بازی`;
check(`Shell weekday dynamic and correct for today («${expected}»)`, rendered === expected, `got «${rendered}»`);
check("weekday is not the hardcoded «چهارشنبه» default-only", rendered !== "چهارشنبه، شبِ بازی" || expectedWeekday === "چهارشنبه");

// 2. help button works on screens WITHOUT onFeedback
for (const [name, path] of [["rankings", "/rankings"], ["replay", "/replay/ui-smoke-probe"]]) {
  await page.goto(`${API}${path}`, { waitUntil: "networkidle" });
  const help = page.getByTestId("button-help");
  await help.waitFor({ timeout: 10_000 });
  await help.click();
  const toast = page.getByTestId("status-feedback");
  const showed = await toast.waitFor({ timeout: 5_000 }).then(() => true).catch(() => false);
  check(`help button shows the default toast on ${name}`, showed);
  if (showed) await page.getByTestId("button-close-feedback").click().catch(() => {});
}

check("no page errors on any visited screen", pageErrors.length === 0, pageErrors.join(" | "));

await browser.close();
server.kill("SIGTERM");
await sleep(500);
console.log(failed === 0 ? "\nUI SYSTEM SMOKE: ALL PASSED ✅" : `\nUI SYSTEM SMOKE: ${failed} FAILED ❌`);
process.exit(failed === 0 ? 0 : 1);
