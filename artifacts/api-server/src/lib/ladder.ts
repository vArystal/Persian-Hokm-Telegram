/**
 * Ladder (2026-09-21) — real-data period leaderboards.
 *
 * Source of truth is the EXISTING `match_records` table (every settled match
 * stores playedAt + both teams' player ids + winner). No fake entries, no new
 * ranking system: period boards rank real wins, tie-broken by hands won and
 * the existing Elo rating. "All time" reuses the existing profile ranking
 * (wins, then rating).
 *
 * Weekly/monthly Top-5 rewards are single-source-of-truth config here
 * (env-overridable), surfaced to clients through GET /rankings/rewards and
 * paid out automatically at period rollover by the sweep via
 * `settleLadderPayouts` (idempotent through the ladder_payouts ledger).
 */
import { playerStore } from "../auth/players";
import { recordTransaction } from "./economy";
import { notify } from "./progression";
import {
  findLadderPayout,
  listMatchRecordsBetween,
  saveLadderPayout,
} from "./persistence";
import { logger } from "./logger";

export type LadderPeriod = "daily" | "weekly" | "monthly" | "all";

export function parseLadderPeriod(raw: string | undefined): LadderPeriod {
  if (raw === "daily" || raw === "weekly" || raw === "monthly" || raw === "all") return raw;
  return "all";
}

const TEHRAN_OFFSET_MS = 3.5 * 60 * 60 * 1000;

/** Tehran calendar date (YYYY-MM-DD) of an instant (fixed +03:30). */
function tehranDay(instant: Date): string {
  return new Date(instant.getTime() + TEHRAN_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC instant of Tehran midnight starting the given day-string. */
function tehranMidnight(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) - TEHRAN_OFFSET_MS);
}

/** ISO-week key of an instant (matches the existing season id, UTC Mondays). */
function isoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export type LadderWindow = {
  period: "daily" | "weekly" | "monthly";
  /** Stable period key, e.g. daily-2026-09-21 / weekly-2026-W38 / monthly-2026-09 */
  key: string;
  start: Date;
  end: Date;
  /** Same-shape window immediately before this one (for real trend deltas). */
  prevStart: Date;
  prevEnd: Date;
};

function windowFor(period: "daily" | "weekly" | "monthly", now: Date): LadderWindow {
  if (period === "daily") {
    const day = tehranDay(now);
    const start = tehranMidnight(day);
    const end = new Date(start.getTime() + 86_400_000);
    const prevStart = new Date(start.getTime() - 86_400_000);
    return { period, key: `daily-${day}`, start, end, prevStart, prevEnd: start };
  }
  if (period === "weekly") {
    const dayNum = now.getUTCDay() || 7; // 1..7 Mon..Sun
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (dayNum - 1)));
    const end = new Date(start.getTime() + 7 * 86_400_000);
    return {
      period,
      key: `weekly-${isoWeekKey(now)}`,
      start,
      end,
      prevStart: new Date(start.getTime() - 7 * 86_400_000),
      prevEnd: start,
    };
  }
  // monthly — Tehran calendar month
  const month = tehranDay(now).slice(0, 7);
  const start = tehranMidnight(`${month}-01`);
  const prevMonthDate = new Date(start.getTime() - 86_400_000); // last day of previous month, Tehran
  const prevMonth = tehranDay(prevMonthDate).slice(0, 7);
  const nextMonthDate = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1));
  const end = new Date(nextMonthDate.getTime() - TEHRAN_OFFSET_MS);
  return {
    period,
    key: `monthly-${month}`,
    start,
    end,
    prevStart: tehranMidnight(`${prevMonth}-01`),
    prevEnd: start,
  };
}

/** Persian label for a period (shown as the ladder header). */
export function ladderPeriodLabel(period: LadderPeriod): string {
  if (period === "daily") return "روزانه";
  if (period === "weekly") return "هفتگی";
  if (period === "monthly") return "ماهانه";
  return "همه‌ی زمان‌ها";
}

export type LadderEntry = {
  playerId: string;
  displayName: string;
  levelTitle: string;
  rating: number;
  /** Total career wins (existing profile stat). */
  wins: number;
  /** Wins inside the selected period (period boards only). */
  periodWins: number;
  /** Hands won inside the selected period. */
  handsWon: number;
  /** REAL rank delta vs the previous period: up | down | same | new | "" */
  trend: string;
};

type PeriodAgg = Map<string, { periodWins: number; handsWon: number }>;

async function aggregateBetween(start: Date, end: Date): Promise<PeriodAgg> {
  const records = await listMatchRecordsBetween(start.toISOString(), end.toISOString());
  const agg: PeriodAgg = new Map();
  for (const record of records) {
    const winnerIds = record.winner === "blue" ? record.bluePlayerIds : record.redPlayerIds;
    const handsWon = record.winner === "blue" ? record.handsBlue : record.handsRed;
    for (const playerId of winnerIds) {
      const current = agg.get(playerId) ?? { periodWins: 0, handsWon: 0 };
      current.periodWins += 1;
      current.handsWon += handsWon;
      agg.set(playerId, current);
    }
  }
  return agg;
}

function rankMap(entries: LadderEntry[]): Map<string, number> {
  const ranks = new Map<string, number>();
  entries.forEach((entry, index) => ranks.set(entry.playerId, index + 1));
  return ranks;
}

/** Sort + trend for period aggregates (real wins in period, real rank delta). */
async function periodEntries(agg: PeriodAgg, prevAgg: PeriodAgg): Promise<LadderEntry[]> {
  // ONE batched profile load for both boards (was: a playerStore.get() per
  // aggregated id — a classic N+1 on every /rankings request). findProfile
  // swallows its own errors, so a missing profile is a plain map miss here,
  // exactly like the old per-id `.catch(() => null)` skip.
  const players = await playerStore.getMany([...agg.keys(), ...prevAgg.keys()]);
  const entries: LadderEntry[] = [];
  for (const [playerId, stats] of agg) {
    const player = players.get(playerId);
    if (!player || player.isBot || playerId.startsWith("bot-") || player.banned) continue;
    entries.push({
      playerId,
      displayName: player.displayName,
      levelTitle: player.levelTitle,
      rating: player.rating,
      wins: player.wins,
      periodWins: stats.periodWins,
      handsWon: stats.handsWon,
      trend: "new",
    });
  }
  entries.sort((a, b) => b.periodWins - a.periodWins || b.handsWon - a.handsWon || b.rating - a.rating);
  // REAL trend: compare rank position against the previous period's board.
  const prevEntries: LadderEntry[] = [];
  for (const [playerId, stats] of prevAgg) {
    const player = players.get(playerId);
    if (!player || player.isBot || playerId.startsWith("bot-")) continue;
    prevEntries.push({ playerId, periodWins: stats.periodWins, handsWon: stats.handsWon, rating: player.rating, displayName: "", levelTitle: "", wins: 0, trend: "" } as LadderEntry);
  }
  prevEntries.sort((a, b) => b.periodWins - a.periodWins || b.handsWon - a.handsWon || b.rating - a.rating);
  const prevRanks = rankMap(prevEntries);
  const currentRanks = rankMap(entries);
  for (const entry of entries) {
    const nowRank = currentRanks.get(entry.playerId)!;
    const prevRank = prevRanks.get(entry.playerId);
    entry.trend = prevRank === undefined ? "new" : prevRank > nowRank ? "up" : prevRank < nowRank ? "down" : "same";
  }
  return entries;
}

/** All-time board: the existing profile ranking (wins, then rating) — real data. */
async function allTimeEntries(): Promise<LadderEntry[]> {
  const entries: LadderEntry[] = [];
  for (const player of playerStore.list()) {
    if (player.isBot || player.id.startsWith("bot-") || player.banned) continue;
    if (player.wins === 0 && player.rating === 1000) continue;
    entries.push({
      playerId: player.id,
      displayName: player.displayName,
      levelTitle: player.levelTitle,
      rating: player.rating,
      wins: player.wins,
      periodWins: player.wins,
      handsWon: 0,
      trend: "",
    });
  }
  entries.sort((a, b) => b.wins - a.wins || b.rating - a.rating);
  return entries;
}

/** Compute the real ladder for a period (all-time = existing profile ranking). */
export async function computeLadder(
  period: LadderPeriod,
  now = new Date(),
): Promise<LadderEntry[]> {
  if (period === "all") return allTimeEntries();
  const win = windowFor(period, now);
  const [agg, prevAgg] = await Promise.all([
    aggregateBetween(win.start, win.end),
    aggregateBetween(win.prevStart, win.prevEnd),
  ]);
  return periodEntries(agg, prevAgg);
}

// ---------------------------------------------------------------------------
// Top-5 rewards — single source of truth, env-overridable (spec §3).
// Balanced for the existing economy: a match win pays ~750 coins, the daily
// wheel tops out at 1000 coins — meaningful, not economy-breaking.
// ---------------------------------------------------------------------------

function commaList(env: string | undefined, fallback: string): number[] {
  const raw = env?.trim() || fallback;
  return raw
    .split(",")
    .map((piece) => Number(piece.trim()))
    .filter((value) => Number.isFinite(value) && value > 0);
}

export type LadderRewardTier = { rank: number; coins: number; gems: number };

function tiers(coins: number[], gems: number[]): LadderRewardTier[] {
  return coins.map((coinsForRank, index) => ({
    rank: index + 1,
    coins: coinsForRank,
    gems: gems[index] ?? 0,
  }));
}

export function ladderRewardConfig(): {
  weekly: LadderRewardTier[];
  monthly: LadderRewardTier[];
} {
  return {
    weekly: tiers(
      commaList(process.env.LADDER_WEEKLY_TOP5_COINS, "5000,3500,2500,1500,1000"),
      [],
    ),
    monthly: tiers(
      commaList(process.env.LADDER_MONTHLY_TOP5_COINS, "15000,10000,7000,4000,2500"),
      commaList(process.env.LADDER_MONTHLY_TOP5_GEMS, "60,40,25,15,10"),
    ),
  };
}

/** Most recently ENDED window of a period type (the one due for payout). */
function lastEndedWindow(period: "weekly" | "monthly", now: Date): LadderWindow {
  const current = windowFor(period, now);
  const start = new Date(current.prevStart.getTime());
  const end = new Date(current.prevEnd.getTime());
  const key = period === "weekly" ? `weekly-${isoWeekKey(start)}` : `monthly-${tehranDay(start).slice(0, 7)}`;
  return { period, key, start, end, prevStart: current.prevStart, prevEnd: current.prevEnd };
}

/**
 * Settle Top-5 payouts for the last fully-ended weekly + monthly periods.
 * Idempotent: the ladder_payouts ledger guarantees each period pays exactly
 * once, even across restarts. No database (in-memory mode) = no payout.
 */
export async function settleLadderPayouts(now = new Date()): Promise<void> {
  for (const periodType of ["weekly", "monthly"] as const) {
    try {
      const window = lastEndedWindow(periodType, now);
      if (window.end.getTime() > now.getTime()) continue; // period not fully ended yet
      const alreadyPaid = await findLadderPayout(window.key);
      if (alreadyPaid) continue;
      const rewardTiers = ladderRewardConfig()[periodType];
      if (rewardTiers.length === 0) continue;
      const board = await periodEntries(await aggregateBetween(window.start, window.end), new Map());
      const top = board.slice(0, rewardTiers.length);
      const recipients: Array<{ playerId: string; rank: number; coins: number; gems: number }> = [];
      for (let index = 0; index < top.length; index += 1) {
        const reward = rewardTiers[index];
        const player = await playerStore.get(top[index].playerId).catch(() => null);
        if (!player) continue;
        if (reward.coins > 0) {
          player.coins += reward.coins;
          await recordTransaction(player, "coins", reward.coins, `پاداش نردبان ${ladderPeriodLabel(periodType)} — رتبه ${reward.rank}`);
        }
        if (reward.gems > 0) {
          player.gems += reward.gems;
          await recordTransaction(player, "gems", reward.gems, `پاداش نردبان ${ladderPeriodLabel(periodType)} — رتبه ${reward.rank}`);
        }
        await playerStore.persist(player);
        await notify(
          player.id,
          "ladder.payout",
          `پاداش نردبان ${ladderPeriodLabel(periodType)}`,
          `رتبه ${reward.rank} این دوره: ${reward.coins.toLocaleString("fa-IR")} سکه${reward.gems > 0 ? ` و ${reward.gems.toLocaleString("fa-IR")} الماس` : ""}`,
        );
        recipients.push({ playerId: player.id, rank: reward.rank, coins: reward.coins, gems: reward.gems });
      }
      await saveLadderPayout({
        periodKey: window.key,
        periodType,
        paidAt: now.toISOString(),
        recipients,
      });
      logger.info({ periodKey: window.key, recipients: recipients.length }, "Ladder Top-5 payout settled");
    } catch (error) {
      logger.warn({ err: error, periodType }, "Ladder payout settlement failed");
    }
  }
}
