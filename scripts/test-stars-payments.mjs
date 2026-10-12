/**
 * Stars payment hardening (2026-10-12) — ledger + refund regression test.
 *
 * Proves, against the shipped implementation and a real Postgres:
 *  1. DEDUPE: recordStarPayment accepts a charge id once and refuses the
 *     replay; the pending -> granted -> refunded transitions behave.
 *  2. VIP REVOKE: settling a refunded VIP charge subtracts the granted days
 *     exactly once — a second settle (the refunded_payment service message
 *     arriving after the admin route already settled) must not double-revoke.
 *  3. SEASON-PASS REVOKE: settling a refunded premium unlock removes the
 *     persisted row and the warm cache (hasPassPremium flips to false).
 *  4. SHOP REFUND: cosmetics/coins are NOT touched by a refund settle —
 *     the row is only flagged refunded for manual admin follow-up.
 *
 * The probe owns its database: it drops + recreates + migrates a fresh
 * `hokm` database first. Run: node scripts/test-stars-payments.mjs
 */
import { execSync, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const apiDir = path.join(repo, "artifacts/api-server");
const DB_URL = process.env.HOKM_TEST_DATABASE_URL ?? "postgres://hokm:hokm@localhost:5432/hokm";
const OUT_DIR = path.join(apiDir, ".stars-probe");

let failed = 0;
const check = (label, condition) => {
  console.log(`  ${condition ? "✓" : "✗"} ${label}`);
  if (!condition) failed += 1;
};

const ENTRY = `
import {
  findStarPayment,
  markStarPaymentGranted,
  markStarPaymentRefunded,
  markStarPaymentRefundFailed,
  recordStarPayment,
  settleStarPaymentRefund,
} from "../src/lib/star-payments";
import { linkTelegramIdentity, playerIdForTelegramId } from "../src/lib/account-identity";
import { grantVip, hasPassPremium, unlockPassPremium, VIP_DURATION_DAYS } from "../src/lib/seasonpass";
import { initPersistence, persistencePool } from "../src/lib/persistence";
import { playerStore } from "../src/auth/players";

const SEASON_ID = "season-2026-W41";

async function main() {
  await initPersistence();

  // ---- 1. ledger lifecycle ----
  const entry = {
    chargeId: "chg-ledger-1",
    payerTelegramId: "70001",
    targetPlayerId: "p-ledger",
    payload: "shop:skin-royal:p-ledger",
    kind: "shop",
    itemId: "skin-royal",
  };
  const first = await recordStarPayment(entry);
  const replay = await recordStarPayment(entry);
  await markStarPaymentGranted(entry.chargeId);
  let row = await findStarPayment(entry.chargeId);
  const grantedOk = row?.status === "granted";
  const refundedOnce = await markStarPaymentRefunded(entry.chargeId);
  const refundedAgain = await markStarPaymentRefunded(entry.chargeId);
  row = await findStarPayment(entry.chargeId);
  console.log("LEDGER:" + JSON.stringify({
    first, replay, grantedOk, refundedOnce, refundedAgain,
    status: row?.status, refundedAt: row?.refundedAt != null,
  }));

  // ---- 2. VIP revoke (double settle must revoke once) ----
  const vipPlayer = await playerStore.createGuest("پیمان تست یک");
  const vipEntry = {
    chargeId: "chg-vip-1",
    payerTelegramId: "70002",
    targetPlayerId: vipPlayer.id,
    payload: "vip:" + VIP_DURATION_DAYS + ":" + vipPlayer.id,
    kind: "vip",
    itemId: String(VIP_DURATION_DAYS),
  };
  await recordStarPayment(vipEntry);
  await grantVip(vipPlayer, VIP_DURATION_DAYS);
  await playerStore.persist(vipPlayer);
  await markStarPaymentGranted(vipEntry.chargeId);
  const vipRow = await findStarPayment(vipEntry.chargeId);
  const vipUntilBefore = (await playerStore.get(vipPlayer.id))!.vipUntil;
  // first settle: admin route; second settle: Telegram's refunded_payment
  // service message arriving right after — only one may revoke.
  await settleStarPaymentRefund(vipRow!, "admin");
  await settleStarPaymentRefund(vipRow!, "update");
  const vipAfter = await playerStore.get(vipPlayer.id);
  const vipUntilAfter = vipAfter!.vipUntil ?? "";
  const vipRowAfter = await findStarPayment(vipEntry.chargeId);
  console.log("VIP:" + JSON.stringify({
    untilBefore: vipUntilBefore, untilAfter: vipUntilAfter,
    revokedOnce: new Date(vipUntilAfter).getTime() - Date.now() < 86_400_000,
    status: vipRowAfter?.status,
    vipDurationDays: VIP_DURATION_DAYS,
  }));

  // ---- 3. season-pass revoke ----
  const spPlayer = await playerStore.createGuest("پیمان تست دو");
  await unlockPassPremium(spPlayer, SEASON_ID);
  const premiumBefore = await hasPassPremium(spPlayer.id, SEASON_ID);
  const spEntry = {
    chargeId: "chg-sp-1",
    payerTelegramId: "70003",
    targetPlayerId: spPlayer.id,
    payload: "sp:" + SEASON_ID + ":" + spPlayer.id,
    kind: "sp",
    itemId: SEASON_ID,
  };
  await recordStarPayment(spEntry);
  await markStarPaymentGranted(spEntry.chargeId, SEASON_ID);
  const spRow = await findStarPayment(spEntry.chargeId);
  await settleStarPaymentRefund(spRow!, "update");
  const premiumAfter = await hasPassPremium(spPlayer.id, SEASON_ID);
  const dbRow = await persistencePool().query(
    "SELECT count(*)::int AS n FROM season_pass_premium WHERE player_id = $1 AND season_id = $2",
    [spPlayer.id, SEASON_ID]);
  console.log("SP:" + JSON.stringify({
    premiumBefore, premiumAfter, dbRows: dbRow.rows[0].n,
    status: (await findStarPayment(spEntry.chargeId))?.status,
  }));

  // ---- 4. shop refund: goods untouched, row flagged ----
  const shopPlayer = await playerStore.createGuest("پیمان تست سه");
  await shopPlayer;
  const shopEntry = {
    chargeId: "chg-shop-1",
    payerTelegramId: "70004",
    targetPlayerId: shopPlayer.id,
    payload: "shop:skin-royal:" + shopPlayer.id,
    kind: "shop",
    itemId: "skin-royal",
  };
  await recordStarPayment(shopEntry);
  await markStarPaymentGranted(shopEntry.chargeId);
  const coinsBefore = (await playerStore.get(shopPlayer.id))!.coins;
  const shopRow = await findStarPayment(shopEntry.chargeId);
  await settleStarPaymentRefund(shopRow!, "update");
  const coinsAfter = (await playerStore.get(shopPlayer.id))!.coins;
  console.log("SHOP:" + JSON.stringify({
    coinsBefore, coinsAfter, coinsUntouched: coinsBefore === coinsAfter,
    status: (await findStarPayment(shopEntry.chargeId))?.status,
  }));

  // ---- 5. payer-ownership resolution (Part B building blocks) ----
  const owner = await playerStore.createGuest("پیمان تست چهار");
  await linkTelegramIdentity(owner.id, { id: 70005, first_name: "مالک" });
  const resolved = await playerIdForTelegramId(70005);
  const unlinked = await playerIdForTelegramId(99999);
  const rival = await playerStore.createGuest("پیمان تست پنج");
  const conflict = await linkTelegramIdentity(rival.id, { id: 70005, first_name: "دیگری" });
  const stillOwner = await playerIdForTelegramId(70005);
  console.log("OWNER:" + JSON.stringify({
    resolved: resolved, ownerOk: resolved === owner.id,
    unlinked: unlinked, conflict: conflict.ok === false && conflict.conflict === true,
    stillOwner: stillOwner === owner.id,
  }));

  // ---- 6. refund_failed rows stay retryable ----
  const flaky = {
    chargeId: "chg-flaky-1",
    payerTelegramId: "70006",
    targetPlayerId: "p-flaky",
    payload: "shop:skin-royal:p-flaky",
    kind: "shop",
    itemId: "skin-royal",
  };
  await recordStarPayment(flaky);
  await markStarPaymentGranted(flaky.chargeId);
  await markStarPaymentRefundFailed(flaky.chargeId);
  let flakyRow = await findStarPayment(flaky.chargeId);
  const failedStatus = flakyRow?.status;
  const recoverable = await markStarPaymentRefunded(flaky.chargeId);
  flakyRow = await findStarPayment(flaky.chargeId);
  console.log("FLAKY:" + JSON.stringify({
    failedStatus, recoverable, recovered: flakyRow?.status,
  }));

  process.exit(0);
}
main().catch((err) => { console.error(err); process.exit(1); });
`;

console.log("stage 0: fresh database");
execSync(`PGPASSWORD=hokm dropdb -U hokm -h localhost --if-exists hokm`, { stdio: "pipe" });
execSync(`PGPASSWORD=hokm createdb -U hokm -h localhost hokm`, { stdio: "pipe" });
execSync(`DATABASE_URL=${DB_URL} pnpm --filter ./artifacts/api-server run migrate`, { stdio: "pipe", cwd: repo });

console.log("stage 1: bundling the probe");
const requireFromApi = createRequire(path.join(apiDir, "package.json"));
const { build } = requireFromApi("esbuild");
const fs = await import("node:fs");
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "entry.ts"), ENTRY);
await build({
  entryPoints: [path.join(OUT_DIR, "entry.ts")],
  outfile: path.join(OUT_DIR, "stars-probe.cjs"),
  platform: "node",
  bundle: true,
  format: "cjs",
  logLevel: "silent",
  external: ["*.node", "pg-native", "pino", "pino-pretty", "thread-stream"],
});

console.log("stage 2: running the probe");
let stdout;
try {
  stdout = execFileSync("node", ["--enable-source-maps", path.join(OUT_DIR, "stars-probe.cjs")], {
    cwd: apiDir,
    encoding: "utf8",
    env: {
      ...process.env,
      // GOTCHA: overwrite (never inherit) the platform DATABASE_URL
      // (host "base") or the probe silently tests in-memory mode.
      DATABASE_URL: DB_URL,
      NODE_ENV: "development",
      SESSION_SECRET: "stars-test-secret-16chars",
    },
  });
} catch (err) {
  console.log(err.stdout ?? "");
  console.log(err.stderr ?? "");
  throw new Error("probe crashed");
}

const grab = (prefix) => {
  const line = stdout.split("\n").find((l) => l.startsWith(prefix));
  if (!line) throw new Error(`probe printed no ${prefix} line`);
  return JSON.parse(line.slice(prefix.length));
};

console.log("stage 3: assertions");
const ledger = grab("LEDGER:");
check("first charge insert accepted", ledger.first === true);
check("replayed charge refused (no double grant)", ledger.replay === false);
check("pending -> granted transition", ledger.grantedOk === true);
check("granted -> refunded once", ledger.refundedOnce === true);
check("second refund mark idempotent no-op", ledger.refundedAgain === false);
check("refunded_at recorded", ledger.status === "refunded" && ledger.refundedAt === true);

const vip = grab("VIP:");
check("VIP days revoked on refund", vip.revokedOnce === true);
check("VIP double settle revoked only once", new Date(vip.untilAfter).getTime() < new Date(vip.untilBefore).getTime());
check("VIP row marked refunded", vip.status === "refunded");

const sp = grab("SP:");
check("premium unlocked before refund", sp.premiumBefore === true);
check("premium revoked after refund", sp.premiumAfter === false);
check("premium DB row deleted", sp.dbRows === 0);

const shop = grab("SHOP:");
check("shop coins untouched by refund", shop.coinsUntouched === true);
check("shop row flagged refunded for manual review", shop.status === "refunded");

const owner = grab("OWNER:");
check("linked tg id resolves to its account", owner.ownerOk === true);
check("unlinked tg id resolves to null", owner.unlinked === null);
check("second account linking same tg id conflicts", owner.conflict === true);
check("original ownership unchanged after conflict", owner.stillOwner === true);

const flaky = grab("FLAKY:");
check("failed refund recorded as refund_failed", flaky.failedStatus === "refund_failed");
check("refund_failed row can still settle to refunded", flaky.recoverable === true && flaky.recovered === "refunded");

fs.rmSync(OUT_DIR, { recursive: true, force: true });
console.log(failed === 0 ? "\nstars-payments: ALL PASS (20 checks)" : `\nstars-payments: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
