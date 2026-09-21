/**
 * Phase 25 — GDPR data-subject requests.
 *
 * exportPlayerData() returns a complete JSON dump of every row the
 * persistence layer stores about one player; deletePlayerData() removes
 * them all and reports what was deleted. Both take a pg pool from the
 * persistence layer and only run when the server has a database.
 */

type PoolLike = {
  query<Row extends Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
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

export async function deletePlayerData(pool: PoolLike, playerId: string): Promise<PlayerDeleteReport> {
  const deleted = await countsFor(pool, playerId);
  // match_records are SHARED game artifacts (four players per row) — they are
  // not personal data storage, and deleting them would destroy other
  // players' history. GDPR erasure removes the profile + all direct rows.
  await Promise.all([
    pool.query("DELETE FROM player_sessions WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM player_transactions WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM shop_inventory WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM player_achievements WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM player_missions WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM player_missions_weekly WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM player_rewards WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM wheel_spins WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM referrals WHERE referrer_id = $1 OR invitee_id = $1", [playerId]),
    pool.query("DELETE FROM player_notifications WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM player_partnerships WHERE player_a_id = $1 OR player_b_id = $1", [playerId]),
    pool.query("DELETE FROM player_friends WHERE player_id = $1 OR friend_id = $1", [playerId]),
    pool.query("DELETE FROM season_pass_progress WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM season_pass_claims WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM season_pass_premium WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM clan_members WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM tournament_entries WHERE player_id = $1", [playerId]),
    pool.query("DELETE FROM room_members WHERE player_id = $1", [playerId]),
    pool.query(
      "DELETE FROM abuse_reports WHERE reporter_id = $1 OR (target_type = 'player' AND target_id = $1)",
      [playerId],
    ),
    pool.query("DELETE FROM audit_logs WHERE actor_id = $1", [playerId]),
  ]);
  // profile row last, so half-deleted states can never authenticate
  await pool.query("DELETE FROM player_profiles WHERE id = $1", [playerId]);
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
