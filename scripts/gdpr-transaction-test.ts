/**
 * REM-004 (DB-002/TEST-008): GDPR delete is all-or-nothing — standalone
 * in-process test against the local Postgres. Bundled run from repo root:
 * artifacts/api-server/node_modules/esbuild/bin/esbuild scripts/gdpr-transaction-test.ts \
 *   --bundle --packages=external --platform=node --format=esm --outfile=lib/db/dist/gdpr-tx-check.mjs
 * node lib/db/dist/gdpr-tx-check.mjs ; rm lib/db/dist/gdpr-tx-check.mjs
 *
 * Proves at the DATABASE level (the smoke suite only observes auth/profile
 * through the API): a mid-transaction failure rolls back EVERY table —
 * sessions, transactions, notifications, audit logs, profile — and the
 * happy path zeroes them all in one COMMIT.
 */
import assert from "node:assert/strict";
import { Pool } from "pg";
import {
  deletePlayerData,
  isGdprDeleteError,
  setGdprDeleteFailureInjection,
} from "../artifacts/api-server/src/lib/gdpr";

const pool = new Pool({ connectionString: "postgres://hokm:hokm@localhost:5432/hokm" });
const playerId = `gdpr-tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

async function count(sql: string, values: unknown[]): Promise<number> {
  const rows = await pool.query<{ n: number }>(sql, values);
  return rows.rows[0]?.n ?? 0;
}

async function fixtures(): Promise<void> {
  await pool.query(
    "INSERT INTO player_profiles (id, display_name, handle) VALUES ($1, $2, $3)",
    [playerId, "تست حذف", "gdpr_tx_test"],
  );
  await pool.query(
    "INSERT INTO player_sessions (id, player_id, expires_at) VALUES ($1, $2, now() + interval '1 day'), ($3, $2, now() + interval '2 day')",
    [`${playerId}-s1`, playerId, `${playerId}-s2`],
  );
  await pool.query(
    "INSERT INTO player_transactions (id, player_id, kind, delta, reason, balance_after) VALUES ($1, $2, 'coins', 50, 'wheel', 550)",
    [`${playerId}-t1`, playerId],
  );
  await pool.query(
    "INSERT INTO player_notifications (id, player_id, type, title) VALUES ($1, $2, 'system', 'سلام')",
    [`${playerId}-n1`, playerId],
  );
  await pool.query(
    "INSERT INTO audit_logs (id, actor_id, action) VALUES ($1, $2, 'wheel.spin')",
    [`${playerId}-a1`, playerId],
  );
}

const ROW_QUERIES: Array<[string, string, unknown[]]> = [
  ["profile", "SELECT count(*)::int AS n FROM player_profiles WHERE id = $1", [playerId]],
  ["sessions", "SELECT count(*)::int AS n FROM player_sessions WHERE player_id = $1", [playerId]],
  ["transactions", "SELECT count(*)::int AS n FROM player_transactions WHERE player_id = $1", [playerId]],
  ["notifications", "SELECT count(*)::int AS n FROM player_notifications WHERE player_id = $1", [playerId]],
  ["auditLogs", "SELECT count(*)::int AS n FROM audit_logs WHERE actor_id = $1", [playerId]],
];

async function snapshot(): Promise<Record<string, number>> {
  const rows: Record<string, number> = {};
  for (const [key, sql, values] of ROW_QUERIES) rows[key] = await count(sql, values);
  return rows;
}

async function main(): Promise<void> {
  // Fixture guard (vacuous-test gotcha): rows must actually exist.
  await fixtures();
  const before = await snapshot();
  assert.equal(before.profile, 1, "fixture: profile row exists");
  assert.equal(before.sessions, 2, "fixture: 2 session rows exist");
  console.log(`PASS  fixture created for ${playerId}: ${JSON.stringify(before)}`);

  // 1. Mid-transaction failure: sessions (statement 1) already deleted when
  //    the loop throws just before transactions (statement 2).
  setGdprDeleteFailureInjection("transactions");
  let failed: unknown;
  try {
    await deletePlayerData(pool, playerId);
    assert.fail("deletePlayerData must throw on injected mid-transaction failure");
  } catch (error) {
    failed = error;
  }
  assert.ok(isGdprDeleteError(failed), `error must be GdprDeleteError, got ${(failed as Error)?.name}`);
  const message = (failed as Error).message;
  assert.ok(message.includes(playerId), "error names the player");
  assert.ok(message.includes("rolled back"), "error states the rollback");
  assert.ok(!/DELETE FROM|SELECT |postgres:\/\//i.test(message), "error message must not leak SQL/DSN");
  const afterFail = await snapshot();
  assert.deepEqual(afterFail, before, "rollback restored EVERY row (no partial erasure)");
  console.log(`PASS  mid-transaction failure rolled back cleanly: ${JSON.stringify(afterFail)}`);

  // 2. Happy path: disarm, delete for real — every table zeroed atomically.
  setGdprDeleteFailureInjection(null);
  const report = await deletePlayerData(pool, playerId);
  const after = await snapshot();
  assert.equal(after.profile, 0, "profile row gone");
  assert.equal(after.sessions, 0, "sessions gone");
  assert.equal(after.transactions, 0, "transactions gone");
  assert.equal(after.notifications, 0, "notifications gone");
  assert.equal(after.auditLogs, 0, "audit rows gone");
  assert.equal(report.deleted.profile, 1, "report counts profile=1");
  assert.equal(report.deleted.sessions, 2, "report counts sessions=2");
  assert.equal(report.deleted.transactions, 1, "report counts transactions=1");
  assert.ok(typeof report.deletedAt === "string", "report has deletedAt");
  console.log(`PASS  happy path: all rows zeroed in one transaction; report counts ${report.deleted.profile}/${report.deleted.sessions}/${report.deleted.transactions}`);

  // 3. Idempotence of the injection toggle: arming a table the account has
  // no rows in still yields a clean failure, not a partial success.
  setGdprDeleteFailureInjection("profile");
  await fixtures();
  try {
    await deletePlayerData(pool, playerId);
    assert.fail("deletePlayerData must throw with injection armed at profile");
  } catch (error) {
    assert.ok(isGdprDeleteError(error), "profile-armed failure is also GdprDeleteError");
  }
  const stillThere = await snapshot();
  assert.equal(stillThere.profile, 1, "profile armed: account survives");
  setGdprDeleteFailureInjection(null);
  await deletePlayerData(pool, playerId);
  const gone = await snapshot();
  assert.deepEqual(gone, { profile: 0, sessions: 0, transactions: 0, notifications: 0, auditLogs: 0 }, "cleanup delete");
  console.log("PASS  failure at any statement position is all-or-nothing; cleanup delete zeroed all rows");

  console.log("\nGDPR TRANSACTION TESTS: 3 passed, 0 failed");
  await pool.end();
}

main().catch(async (error) => {
  console.error("GDPR TRANSACTION TESTS: FAILED —", error);
  setGdprDeleteFailureInjection(null);
  await pool.query("DELETE FROM player_profiles WHERE id = $1", [playerId]).catch(() => undefined);
  await pool.end().catch(() => undefined);
  process.exit(1);
});
