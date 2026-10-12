/**
 * Finding #10 probe: future-dated initData is rejected beyond clock skew.
 * Bundles src/auth/telegram.ts with esbuild and drives the validator
 * directly with signed initData (buildTelegramInitData computes the HMAC).
 * Run: node scripts/test-initdata-future.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

process.env.DATABASE_URL = "postgres://hokm:hokm@localhost:5432/hokm"; // overwrite platform env (documented gotcha)
process.env.NODE_ENV = "production"; // plain pino JSON — pino-pretty transport cannot resolve from /tmp
process.env.SESSION_SECRET = "probe-secret-at-least-32-chars-long";

const repo = path.resolve(import.meta.dirname, "..");
const outDir = mkdtempSync(path.join(tmpdir(), "initdata-"));
const bundle = path.join(outDir, "telegram.cjs");

try {
  execFileSync(
    path.join(repo, "artifacts/api-server/node_modules/.bin/esbuild"),
    [
      path.join(repo, "artifacts/api-server/src/auth/telegram.ts"),
      "--bundle", "--platform=node", "--format=cjs",
      `--outfile=${bundle}`,
    ],
    { stdio: "pipe" },
  );
  const { validateTelegramInitDataDetailed, buildTelegramInitData } = createRequire(import.meta.url)(bundle);

  // Any dummy token works — HMAC is computed with the same token on both sides.
  const token = "123456:TEST-TOKEN";
  const user = { id: 987654321, first_name: "پروب" };
  const now = Math.floor(Date.now() / 1000);

  let failures = 0;
  const ok = (label) => console.log(`  ✓ ${label}`);
  const fail = (label, detail) => { failures += 1; console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`); };
  const reasonOf = (authDate) => {
    const initData = buildTelegramInitData(token, user, authDate);
    return validateTelegramInitDataDetailed(initData, token);
  };

  const fresh = reasonOf(now);
  if (fresh.reason === null && fresh.identity?.user.id === user.id) ok("fresh initData still accepted (regression guard)");
  else fail("fresh initData must pass", `reason=${fresh.reason}`);

  const old = reasonOf(now - 3 * 24 * 3600);
  if (old.reason === "stale") ok("3-day-old initData still rejected as stale (regression guard)");
  else fail("stale check changed", `reason=${old.reason}`);

  const skew = reasonOf(now + 2 * 60);
  if (skew.reason === null) ok("auth_date 2 minutes in the future accepted (clock-skew allowance)");
  else fail("skew window too tight", `reason=${skew.reason}`);

  const future = reasonOf(now + 10 * 60);
  if (future.reason === "future_dated" && future.identity === null) ok("auth_date 10 minutes in the future rejected as future_dated");
  else fail("future-dated must be rejected", `reason=${future.reason}`);

  const far = reasonOf(now + 365 * 24 * 3600);
  if (far.reason === "future_dated") ok("auth_date a year ahead rejected as future_dated");
  else fail("far-future must be rejected", `reason=${far.reason}`);

  // tampered: change auth_date AFTER signing — must fail signature check
  const signed = buildTelegramInitData(token, user, now);
  const params = new URLSearchParams(signed);
  params.set("auth_date", String(now + 3600)); // keep the original signed hash
  const tampered = validateTelegramInitDataDetailed(params.toString(), token);
  if (tampered.reason === "hash_mismatch" || tampered.reason === "future_dated") ok(`post-signature date bump fails (${tampered.reason})`);
  else fail("tampered future date must fail", `reason=${tampered.reason}`);

  console.log(failures === 0 ? "initdata-future: ALL PASSED ✅" : `initdata-future: ${failures} FAILED ❌`);
  process.exit(failures === 0 ? 0 : 1);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
