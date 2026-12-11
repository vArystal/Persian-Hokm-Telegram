/**
 * Phase 25 — GDPR data-subject requests.
 *
 * exportPlayerData() returns a complete JSON dump of every row the
 * persistence layer stores about one player; deletePlayerData() removes
 * them all and reports what was deleted. Both take a pg pool from the
 * persistence layer and only run when the server has a database.
 */

type PoolQuery = {
  query<Row extends Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
};

/**
 * A single pooled client checked out for one transaction. A transaction must
 * run all of its statements on ONE client, sequentially — a client cannot
 * run statements concurrently, so Promise.all is forbidden inside it.
 */
type PoolClientLike = PoolQuery & {
  release(): void;
};

/** REM-004: the pool must expose connect() so deletePlayerData can open a
 * per-request transaction. pg.Pool satisfies this structurally. */
type PoolLike = PoolQuery & {
  connect(): Promise<PoolClientLike>;
};

type Row = Record<string, unknown>;

export type PlayerDataExport = {
  exportedAt: string;
  playerId: string;
  profile: Row | null;
  sessions: Row[];
  transactions: Row[];
  inventory: Row[];
  achievements: Row[];
  missionsDaily: Row[];
  missionsWeekly: Row[];
  rewards: Row[];
  wheelSpins: Row[];
  referrals: { asReferrer: Row[]; asInvitee: Row[] };
  notifications: Row[];
  partnerships: Row[];
  friends: Row[];
  seasonPass: { progress: Row[]; claims: Row[]; premium: Row[] };
  clans: Row[];
  tournaments: Row[];
  matches: Row[];
  rooms: Row[];
  abuseReports: Row[];
  auditLogs: Row[];
};

async function many(pool: PoolLike, sql: string, values: unknown[] = []): Promise<Row[]> {
  const result = await pool.query<Row>(sql, values);
  return result.rows as Row[];
}

export async function exportPlayerData(pool: PoolLike, playerId: string): Promise<PlayerDataExport> {
  const [
    profileRows,
    sessions,
    transactions,
    inventory,
    achievements,
    missionsDaily,
    missionsWeekly,
    rewards,
    wheelSpins,
    referralsAsReferrer,
    referralsAsInvitee,
    notifications,
    partnerships,
    friends,
    passProgress,
    passClaims,
    passPremium,
    clans,
    tournaments,
    matches,
    rooms,
    abuseReports,
    auditLogs,
  ] = await Promise.all([
    many(pool, "SELECT * FROM player_profiles WHERE id = $1", [playerId]),
    many(pool, "SELECT * FROM player_sessions WHERE player_id = $1 ORDER BY issued_at", [playerId]),
    many(pool, "SELECT * FROM player_transactions WHERE player_id = $1 ORDER BY created_at", [playerId]),
    many(pool, "SELECT * FROM shop_inventory WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM player_achievements WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM player_missions WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM player_missions_weekly WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM player_rewards WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM wheel_spins WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM referrals WHERE referrer_id = $1", [playerId]),
    many(pool, "SELECT * FROM referrals WHERE invitee_id = $1", [playerId]),
    many(pool, "SELECT * FROM player_notifications WHERE player_id = $1 ORDER BY created_at", [playerId]),
    many(pool, "SELECT * FROM player_partnerships WHERE player_a_id = $1 OR player_b_id = $1", [playerId]),
    many(pool, "SELECT * FROM player_friends WHERE player_id = $1 OR friend_id = $1", [playerId]),
    many(pool, "SELECT * FROM season_pass_progress WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM season_pass_claims WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM season_pass_premium WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM clan_members WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM tournament_entries WHERE player_id = $1", [playerId]),
    // jsonb ? operator: does the array contain this string?
    many(pool, "SELECT * FROM match_records WHERE blue_player_ids ? $1 OR red_player_ids ? $1 ORDER BY played_at", [playerId]),
    many(pool, "SELECT * FROM room_members WHERE player_id = $1", [playerId]),
    many(pool, "SELECT * FROM abuse_reports WHERE reporter_id = $1 OR (target_type = 'player' AND target_id = $1)", [playerId]),
    many(pool, "SELECT * FROM audit_logs WHERE actor_id = $1 ORDER BY created_at", [playerId]),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    playerId,
    profile: profileRows[0] ?? null,
    sessions,
    transactions,
    inventory,
    achievements,
    missionsDaily,
    missionsWeekly,
    rewards,
    wheelSpins,
    referrals: { asReferrer: referralsAsReferrer, asInvitee: referralsAsInvitee },
    notifications,
    partnerships,
    friends,
    seasonPass: { progress: passProgress, claims: passClaims, premium: passPremium },
    clans,
    tournaments,
    matches,
    rooms,
    abuseReports,
    auditLogs,
  };
}

export type PlayerDeleteReport = {
  playerId: string;
  deletedAt: string;
  deleted: Record<string, number>;
};

/** Row counts per table BEFORE deletion, so the report reflects reality. */
async function countsFor(pool: PoolLike, playerId: string): Promise<Record<string, number>> {
  const queries: Array<[string, string, unknown[]]> = [
    ["profile", "SELECT count(*)::int AS n FROM player_profiles WHERE id = $1", [playerId]],
    ["sessions", "SELECT count(*)::int AS n FROM player_sessions WHERE player_id = $1", [playerId]],
    ["transactions", "SELECT count(*)::int AS n FROM player_transactions WHERE player_id = $1", [playerId]],
    ["inventory", "SELECT count(*)::int AS n FROM shop_inventory WHERE player_id = $1", [playerId]],
    ["achievements", "SELECT count(*)::int AS n FROM player_achievements WHERE player_id = $1", [playerId]],
    ["missionsDaily", "SELECT count(*)::int AS n FROM player_missions WHERE player_id = $1", [playerId]],
    ["missionsWeekly", "SELECT count(*)::int AS n FROM player_missions_weekly WHERE player_id = $1", [playerId]],
    ["rewards", "SELECT count(*)::int AS n FROM player_rewards WHERE player_id = $1", [playerId]],
    ["wheelSpins", "SELECT count(*)::int AS n FROM wheel_spins WHERE player_id = $1", [playerId]],
    ["referrals", "SELECT count(*)::int AS n FROM referrals WHERE referrer_id = $1 OR invitee_id = $1", [playerId]],
    ["notifications", "SELECT count(*)::int AS n FROM player_notifications WHERE player_id = $1", [playerId]],
    ["partnerships", "SELECT count(*)::int AS n FROM player_partnerships WHERE player_a_id = $1 OR player_b_id = $1", [playerId]],
    ["friends", "SELECT count(*)::int AS n FROM player_friends WHERE player_id = $1 OR friend_id = $1", [playerId]],
    ["seasonPassProgress", "SELECT count(*)::int AS n FROM season_pass_progress WHERE player_id = $1", [playerId]],
    ["seasonPassClaims", "SELECT count(*)::int AS n FROM season_pass_claims WHERE player_id = $1", [playerId]],
    ["seasonPassPremium", "SELECT count(*)::int AS n FROM season_pass_premium WHERE player_id = $1", [playerId]],
    ["clanMemberships", "SELECT count(*)::int AS n FROM clan_members WHERE player_id = $1", [playerId]],
    ["tournamentEntries", "SELECT count(*)::int AS n FROM tournament_entries WHERE player_id = $1", [playerId]],
    ["roomMemberships", "SELECT count(*)::int AS n FROM room_members WHERE player_id = $1", [playerId]],
    ["abuseReports", "SELECT count(*)::int AS n FROM abuse_reports WHERE reporter_id = $1 OR (target_type = 'player' AND target_id = $1)", [playerId]],
    ["auditLogs", "SELECT count(*)::int AS n FROM audit_logs WHERE actor_id = $1", [playerId]],
  ];
  const deleted: Record<string, number> = {};
  await Promise.all(
    queries.map(async ([key, sql, values]) => {
      const rows = await pool.query<{ n: number }>(sql, values);
      deleted[key] = rows.rows[0]?.n ?? 0;
    }),
  );
  return deleted;
}

/**
 * REM-004: thrown when the transactional GDPR deletion fails at any point.
 * The transaction has already been rolled back — the account is fully
 * intact. The message deliberately carries no SQL, DSN, or driver detail.
 */
export class GdprDeleteError extends Error {
  override readonly name = "GdprDeleteError";
  readonly playerId: string;
  constructor(playerId: string, cause?: unknown) {
    super(`GDPR account deletion failed for ${playerId}; transaction rolled back, account untouched`);
    this.playerId = playerId;
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

/** Duck-typed check on the error NAME (not instanceof) — see persistence-error.ts. */
export const isGdprDeleteError = (error: unknown): boolean =>
  Boolean(error) && typeof error === "object" && (error as { name?: string }).name === "GdprDeleteError";

/** Persian message for failed deletions — never leaks SQL, DSNs, or paths. */
export const GDPR_DELETE_FAILURE_MESSAGE =
  "حذف حساب الان ممکن نیست؛ هیچ داده‌ای تغییر نکرده است. کمی بعد دوباره تلاش کن.";

// --- REM-004: mid-transaction failure injection (TEST-008) -------------------
// Test-only: when armed with a table key, the deletion loop throws right
// BEFORE that table's statement — after earlier tables were already deleted
// inside the OPEN transaction, proving the ROLLBACK restores every row.
// Armed/disarmed by an admin-gated route; never enabled in production.
let injectFailureAtTable: string | null = null;
export function setGdprDeleteFailureInjection(table: string | null): void {
  injectFailureAtTable = typeof table === "string" && table ? table : null;
}
export function isGdprDeleteFailureInjection(): string | null {
  return injectFailureAtTable;
}

/**
 * Deletion plan, in order. All dependent tables first, player_profiles LAST
 * (same coverage and order as the pre-REM-004 code): a half-deleted state
 * can never authenticate because the profile row is only removed once every
 * other row is already gone inside the same transaction.
 * match_records are SHARED game artifacts (four players per row) — they are
 * not personal data storage, and deleting them would destroy other
 * players' history. GDPR erasure removes the profile + all direct rows.
 */
const PLAYER_DELETE_STATEMENTS: Array<{ key: string; sql: string }> = [
  { key: "sessions", sql: "DELETE FROM player_sessions WHERE player_id = $1" },
  { key: "transactions", sql: "DELETE FROM player_transactions WHERE player_id = $1" },
  { key: "inventory", sql: "DELETE FROM shop_inventory WHERE player_id = $1" },
  { key: "achievements", sql: "DELETE FROM player_achievements WHERE player_id = $1" },
  { key: "missionsDaily", sql: "DELETE FROM player_missions WHERE player_id = $1" },
  { key: "missionsWeekly", sql: "DELETE FROM player_missions_weekly WHERE player_id = $1" },
  { key: "rewards", sql: "DELETE FROM player_rewards WHERE player_id = $1" },
  { key: "wheelSpins", sql: "DELETE FROM wheel_spins WHERE player_id = $1" },
  { key: "referrals", sql: "DELETE FROM referrals WHERE referrer_id = $1 OR invitee_id = $1" },
  { key: "notifications", sql: "DELETE FROM player_notifications WHERE player_id = $1" },
  { key: "partnerships", sql: "DELETE FROM player_partnerships WHERE player_a_id = $1 OR player_b_id = $1" },
  { key: "friends", sql: "DELETE FROM player_friends WHERE player_id = $1 OR friend_id = $1" },
  { key: "seasonPassProgress", sql: "DELETE FROM season_pass_progress WHERE player_id = $1" },
  { key: "seasonPassClaims", sql: "DELETE FROM season_pass_claims WHERE player_id = $1" },
  { key: "seasonPassPremium", sql: "DELETE FROM season_pass_premium WHERE player_id = $1" },
  { key: "clanMemberships", sql: "DELETE FROM clan_members WHERE player_id = $1" },
  { key: "tournamentEntries", sql: "DELETE FROM tournament_entries WHERE player_id = $1" },
  { key: "roomMemberships", sql: "DELETE FROM room_members WHERE player_id = $1" },
  { key: "abuseReports", sql: "DELETE FROM abuse_reports WHERE reporter_id = $1 OR (target_type = 'player' AND target_id = $1)" },
  { key: "auditLogs", sql: "DELETE FROM audit_logs WHERE actor_id = $1" },
  // profile row last, so half-deleted states can never authenticate
  { key: "profile", sql: "DELETE FROM player_profiles WHERE id = $1" },
];

export async function assertPlayerMutable(pool: PoolQuery, playerId: string): Promise<void> {
  const result = await pool.query<{ protected: boolean }>("SELECT protected FROM player_profiles WHERE id = $1", [playerId]);
  if (result.rows[0]?.protected) throw new GdprDeleteError(playerId, new Error("Protected profile is immutable"));
}

export async function deletePlayerData(pool: PoolLike, playerId: string): Promise<PlayerDeleteReport> {
  await assertPlayerMutable(pool, playerId);
  const deleted = await countsFor(pool, playerId);
  // REM-004 (DB-002): ONE transaction, ONE client, sequential statements.
  // A crash or error after any delete rolls the whole thing back — a
  // partially erased account can never exist. The client is checked out
  // per request (never shared across concurrent requests) and always
  // released in finally.
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const statement of PLAYER_DELETE_STATEMENTS) {
      if (injectFailureAtTable === statement.key) {
        throw new Error(`INJECTED mid-transaction failure at ${statement.key}`);
      }
      await client.query(statement.sql, [playerId]);
    }
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      // The connection is dying (crash, network loss). Surface both errors:
      // the account may be partially deleted in this worst case, but the
      // caller still receives a clear 5xx — never a success.
      console.error("[gdpr] ROLLBACK failed after a delete error:", { playerId, rollbackError, error });
    }
    throw new GdprDeleteError(playerId, error);
  } finally {
    client.release();
  }
  return { playerId, deletedAt: new Date().toISOString(), deleted };
}


/**
 * Purge persisted bot-seat profiles (bot-%). Bots are synthetic filler, not
 * players: settlement persists their profiles (coins/xp/rating), which used to
 * leak onto leaderboards as fake data after every restart. Called at boot,
 * before any live match can create fresh bots — so only orphan rows from
 * finished matches are ever removed. Idempotent.
 */
export async function purgeBotProfiles(
  pool: NonNullable<Parameters<typeof deletePlayerData>[0]>,
  botIds: string[],
): Promise<number> {
  let purged = 0;
  for (const botId of botIds) {
    try {
      await deletePlayerData(pool, botId);
      purged += 1;
    } catch (error) {
      // a single stuck row must never block boot
      console.warn("[gdpr] bot profile purge failed:", botId, error);
    }
  }
  return purged;
}
