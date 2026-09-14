import { logger } from "./logger";

/**
 * Phase 25 — admin analytics.
 *
 * Retention/funnel counters computed ENTIRELY from data the persistence
 * layer already stores (player_sessions heartbeats + match_records); no new
 * tracking infrastructure.
 *
 * All day bucketing uses Asia/Tehran (+03:30, fixed since 2022).
 */

const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;

/** Tehran calendar date (YYYY-MM-DD) of an instant. */
function tehranDay(instant: Date): string {
  return new Date(instant.getTime() + TEHRAN_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC instant of Tehran midnight starting the given day-string. */
function tehranMidnight(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - TEHRAN_OFFSET_MS);
}

type DailyRow = { date: string; dau: number; matches: number; sessions: number };

export type AdminAnalytics = {
  generatedAt: string;
  /** number of Tehran days covered, including today */
  days: number;
  daily: DailyRow[];
  totals: {
    players: number;
    matches: number;
    sessions: number;
  };
  /** average last_seen_at - issued_at over sessions last seen in the window */
  avgSessionMinutes: number;
};

type PoolLike = {
  query<Row extends Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: Row[] }>;
};

function addDays(day: string, delta: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + delta * 86400000).toISOString().slice(0, 10);
}

/**
 * Compute the last `days` Tehran days of DAU / matches / sessions plus the
 * average session length. Caller supplies a pg pool (from the persistence
 * layer).
 */
export async function computeAdminAnalytics(pool: PoolLike, days = 7): Promise<AdminAnalytics> {
  const today = tehranDay(new Date());
  const windowStart = tehranMidnight(addDays(today, -(days - 1)));

  // DAU: distinct players who played a match that day (match_records) UNION
  // players whose session last heartbeated that day (player_sessions).
  const dauRows = await pool.query<{ day: string; dau: string }>(
    `WITH act AS (
       SELECT (played_at AT TIME ZONE 'Asia/Tehran')::date AS d, pid FROM (
         SELECT played_at, jsonb_array_elements_text(blue_player_ids || red_player_ids) AS pid
         FROM match_records WHERE played_at >= $1
       ) m
       UNION
       SELECT (last_seen_at AT TIME ZONE 'Asia/Tehran')::date AS d, player_id AS pid
       FROM player_sessions WHERE last_seen_at >= $1
     )
     SELECT d::text AS day, count(DISTINCT pid) AS dau FROM act GROUP BY d`,
    [windowStart],
  );
  // matches per day
  const matchRows = await pool.query<{ day: string; matches: string }>(
    `SELECT (played_at AT TIME ZONE 'Asia/Tehran')::date::text AS day, count(*) AS matches
     FROM match_records WHERE played_at >= $1 GROUP BY 1`,
    [windowStart],
  );
  // sessions whose last heartbeat fell on each day
  const sessionRows = await pool.query<{ day: string; sessions: string }>(
    `SELECT (last_seen_at AT TIME ZONE 'Asia/Tehran')::date::text AS day, count(*) AS sessions
     FROM player_sessions WHERE last_seen_at >= $1 GROUP BY 1`,
    [windowStart],
  );
  // average session length (minutes) over sessions last seen in the window
  const sessionStats = await pool.query<{ avg_minutes: string | null; sessions: string }>(
    `SELECT avg(EXTRACT(EPOCH FROM (last_seen_at - issued_at)) / 60.0) AS avg_minutes, count(*) AS sessions
     FROM player_sessions WHERE last_seen_at >= $1`,
    [windowStart],
  );
  const totals = await pool.query<{ players: string; matches: string }>(
    `SELECT (SELECT count(*) FROM player_profiles) AS players,
            (SELECT count(*) FROM match_records WHERE played_at >= $1) AS matches`,
    [windowStart],
  );

  const dauByDay = new Map(dauRows.rows.map((row) => [row.day, Number(row.dau)]));
  const matchesByDay = new Map(matchRows.rows.map((row) => [row.day, Number(row.matches)]));
  const sessionsByDay = new Map(sessionRows.rows.map((row) => [row.day, Number(row.sessions)]));

  const daily: DailyRow[] = [];
  for (let i = 0; i < days; i += 1) {
    const date = addDays(today, -i);
    daily.push({
      date,
      dau: dauByDay.get(date) ?? 0,
      matches: matchesByDay.get(date) ?? 0,
      sessions: sessionsByDay.get(date) ?? 0,
    });
  }

  const avgSessionMinutes = Math.round((Number(sessionStats.rows[0]?.avg_minutes ?? 0) || 0) * 100) / 100;
  logger.info(
    `analytics: ${days}d window — today dau=${daily[0]?.dau} matches=${daily[0]?.matches} avgSession=${avgSessionMinutes}min`,
  );
  return {
    generatedAt: new Date().toISOString(),
    days,
    daily,
    totals: {
      players: Number(totals.rows[0]?.players ?? 0),
      matches: Number(totals.rows[0]?.matches ?? 0),
      sessions: Number(sessionStats.rows[0]?.sessions ?? 0),
    },
    avgSessionMinutes,
  };
}
