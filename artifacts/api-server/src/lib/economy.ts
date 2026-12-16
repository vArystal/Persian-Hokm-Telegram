/**
 * Economy layer (Phase 6): transaction ledger, seasons with weekend events,
 * and the weekly tournament.
 *
 * State lives in memory and is mirrored to PostgreSQL when DATABASE_URL is
 * configured, following the same pattern as the rest of the persistence layer.
 */
import { randomInt } from "node:crypto";
import { referralCodeFor, type Player } from "../auth/players";
import { vipMultiplierFor } from "./seasonpass";
import {
  countReferralsByReferrer,
  findReferralByInvitee,
  findWheelSpin,
  listTournamentEntries,
  listTransactions,
  persistencePool,
  saveProfile,
  saveReferral,
  saveTournamentEntry,
  saveTransaction,
  saveWheelSpin,
  type TournamentEntrySnapshot,
  type TransactionSnapshot,
} from "./persistence";
import { HydratedMap } from "./hydrated-map";
import { notify } from "./progression";
import { faDigits, festivalCalendar, festivalsForYear, iranWeekOfYear } from "./iran-calendar";

// ---------------------------------------------------------------------------
// Transaction ledger
// ---------------------------------------------------------------------------

const ledgerCache = new HydratedMap<TransactionSnapshot[]>();

/** Record a coin/gem delta and keep the newest 100 entries per player. */
export async function recordTransaction(
  player: Player,
  kind: "coins" | "gems",
  delta: number,
  reason: string,
): Promise<void> {
  const entry: TransactionSnapshot = {
    id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    playerId: player.id,
    kind,
    delta,
    reason,
    balanceAfter: kind === "coins" ? player.coins : player.gems,
    createdAt: new Date().toISOString(),
  };
  const list = ledgerCache.get(player.id) ?? [];
  list.unshift(entry);
  if (list.length > 100) list.length = 100;
  ledgerCache.set(player.id, list);
  await saveTransaction(entry);
}

/** Newest-first ledger for a player (memory first, DB hydration fallback). */
export async function transactionsFor(playerId: string): Promise<TransactionSnapshot[]> {
  const merged = await ledgerCache.getOrHydrate(playerId, async (_key, current) => {
    const persisted = await listTransactions(playerId, 100);
    const seen = new Set<string>();
    return [...(current ?? []), ...persisted].filter(
      (entry) => (seen.has(entry.id) ? false : (seen.add(entry.id), true)),
    );
  });
  return merged ?? [];
}

// ---------------------------------------------------------------------------
// Seasons
// ---------------------------------------------------------------------------

export type Season = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  accent: string;
  eventTitle: string | null;
  eventMultiplier: number;
};

function isoWeekKey(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

const SEASON_ACCENTS = ["amber", "rose", "emerald", "sky"];

export function currentSeason(now = new Date()): Season {
  const key = isoWeekKey(now);
  const day = now.getUTCDay(); // 0 Sun .. 6 Sat
  const weekend = day === 4 || day === 5; // Thursday / Friday — Iranian weekend
  const accent = SEASON_ACCENTS[(Number(key.slice(-2)) || 1) % SEASON_ACCENTS.length];
  // Season boundaries = the ISO week: Monday 00:00 UTC → next Monday 00:00 UTC.
  const dayNum = now.getUTCDay() || 7; // 1..7 Mon..Sun
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (dayNum - 1)));
  const nextMonday = new Date(monday);
  nextMonday.setUTCDate(monday.getUTCDate() + 7);
  return {
    id: `season-${key}`,
    // Solar Hijri label (owner request): the season NAME follows the Persian
    // calendar. The id stays the ISO week key so existing season-pass claims,
    // prizes and tournament rows keep resolving to the same season.
    title: `فصل ${faDigits(iranWeekOfYear(now).year)} · هفتهٔ ${faDigits(iranWeekOfYear(now).week)}`,
    startsAt: monday.toISOString(),
    endsAt: nextMonday.toISOString(),
    accent,
    eventTitle: weekend ? "رویداد آخر هفته — پاداش دوبرابر" : null,
    eventMultiplier: weekend ? 2 : 1,
  };
}

/** Keep the existing weekly season outside ceremonies; never label September Yalda. */
export function currentTournamentSeason(now = new Date()): Season {
  const event = festivalCalendar(now).active;
  if (!event) return currentSeason(now);
  return { id: `festival-${event.year}-${event.key}`, title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, accent: event.key, eventTitle: event.name, eventMultiplier: 1 };
}

export function resolveTournamentSeason(id: string): Season | null {
  const festival = /^festival-(\d+)-([a-z]+)$/.exec(id);
  if (festival) {
    const event = festivalsForYear(Number(festival[1])).find(f => f.key === festival[2]);
    return event ? { id, title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, accent: event.key, eventTitle: event.name, eventMultiplier: 1 } : null;
  }
  const weekly = /^season-(\d+)-W(\d+)$/.exec(id);
  if (!weekly) return null;
  const jan4 = new Date(Date.UTC(Number(weekly[1]), 0, 4));
  jan4.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (Number(weekly[2]) - 1) * 7);
  return currentSeason(jan4);
}

/** Recover ended festival rewards on the next tournament read/join, including after restart. */
export async function settleEndedTournaments(resolvePlayer: (id: string) => Promise<Player | null> | Player | null) {
  const ids = new Set((await listTournamentEntries()).map(e => e.seasonId));
  for (const id of ids) {
    if (!id.startsWith("festival-")) continue;
    const season = resolveTournamentSeason(id);
    if (season && Date.parse(season.endsAt) <= Date.now()) await settleSeasonPrizes(season, resolvePlayer);
  }
}

// ---------------------------------------------------------------------------
// Weekly tournament
// ---------------------------------------------------------------------------

export const TOURNAMENT_ENTRY_COINS = 200;
export const TOURNAMENT_PRIZES = [2500, 1500, 1000];

type TournamentState = {
  seasonId: string;
  entries: Map<string, number>; // playerId -> points
};

const tournamentCache = new HydratedMap<TournamentState>();
let tournamentHydratedSeason: string | null = null;

export type TournamentView = {
  id: string;
  title: string;
  entryCoins: number;
  prizeCoins: number;
  joined: number;
  endsAt: string;
  joinedByMe: boolean;
  myPoints: number;
  calendar: ReturnType<typeof festivalCalendar>;
  rewards: Array<{ rank: number; coins: number }>;
  startsAt: string;
  theme: string;
  standings: Array<{ playerId: string; displayName: string; points: number }>;
};

async function tournamentState(seasonId: string): Promise<TournamentState> {
  let state = tournamentCache.get(seasonId);
  if (state) return state;
  state = { seasonId, entries: new Map() };
  if (tournamentHydratedSeason !== seasonId) {
    const persisted: TournamentEntrySnapshot[] = await listTournamentEntries(seasonId);
    for (const row of persisted) state.entries.set(row.playerId, row.points);
    tournamentHydratedSeason = seasonId;
  }
  tournamentCache.set(seasonId, state);
  return state;
}

export async function weeklyTournament(
  playerId: string,
  displayName: string,
  season = currentTournamentSeason(),
  nameOf?: (playerId: string) => string | undefined | Promise<string | undefined>,
): Promise<TournamentView> {
  const state = await tournamentState(season.id);
  const sorted = [...state.entries.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const standings = [];
  for (const [id, points] of sorted) {
    const name = nameOf ? await nameOf(id) : undefined;
    standings.push({ playerId: id, displayName: name ?? (id === playerId ? displayName : id), points });
  }
  return {
    id: `tournament-${season.id}`,
    title: season.eventTitle && season.id.startsWith("festival-") ? season.title : "جام هفتگی حکم",
    calendar: festivalCalendar(),
    rewards: TOURNAMENT_PRIZES.map((coins, index) => ({ rank: index + 1, coins })),
    startsAt: season.startsAt,
    theme: season.id.startsWith("festival-") ? season.accent : "weekly",
    entryCoins: TOURNAMENT_ENTRY_COINS,
    prizeCoins: TOURNAMENT_PRIZES.reduce((sum, prize) => sum + prize, 0),
    joined: state.entries.size,
    endsAt: season.endsAt,
    joinedByMe: state.entries.has(playerId),
    myPoints: state.entries.get(playerId) ?? 0,
    standings,
  };
}

export async function joinTournament(
  player: Player,
  season = currentTournamentSeason(),
  nameOf?: (playerId: string) => string | undefined | Promise<string | undefined>,
): Promise<TournamentView> {
  const state = await tournamentState(season.id);
  if (state.entries.has(player.id)) {
    throw new Error("تو از قبل در تورنمنت این هفته ثبت‌نام کرده‌ای.");
  }
  if (player.coins < TOURNAMENT_ENTRY_COINS) throw new Error("سکه کافی برای ورود به تورنمنت نداری.");
  player.coins -= TOURNAMENT_ENTRY_COINS;
  state.entries.set(player.id, 0);
  await saveTournamentEntry({ playerId: player.id, seasonId: season.id, points: 0, joinedAt: new Date().toISOString() });
  return weeklyTournament(player.id, player.displayName, season, nameOf);
}

/** Award tournament points for a finished match (entrants only). */
export async function awardTournamentPoints(
  season: Season,
  winnerIds: string[],
  points: number,
): Promise<void> {
  if (points <= 0) return;
  const state = await tournamentState(season.id);
  for (const id of winnerIds) {
    if (!state.entries.has(id)) continue;
    const next = (state.entries.get(id) ?? 0) + points;
    state.entries.set(id, next);
    await saveTournamentEntry({ playerId: id, seasonId: season.id, points: next, joinedAt: new Date().toISOString() });
  }
}

/**
 * Settle the prizes of a finished season: the top 3 entrants by points are
 * paid from the prize pool, ledgered, and notified. Idempotent per season.
 */
const settledSeasons = new Set<string>();

export async function settleSeasonPrizes(
  season: Season,
  resolvePlayer: (playerId: string) => Promise<Player | null> | Player | null,
): Promise<void> {
  if (Date.parse(season.endsAt) > Date.now() || settledSeasons.has(season.id)) return;
  settledSeasons.add(season.id);
  const state = await tournamentState(season.id);
  const ranked = [...state.entries.entries()].sort((a, b) => b[1] - a[1]).slice(0, TOURNAMENT_PRIZES.length);
  if (ranked.length === 0) return;
  for (let index = 0; index < ranked.length; index += 1) {
    const [playerId, points] = ranked[index];
    const player = await resolvePlayer(playerId);
    const prize = TOURNAMENT_PRIZES[index];
    const place = ["اول", "دوم", "سوم"][index];
    const title = `در تورنمنت ${season.title} ${place} شدی!`;
    const body = `${points} امتیاز · جایزه ${prize} سکه`;
    if (player) {
      const reason = `جایزه تورنمنت ${season.id} رتبه ${index + 1}`;
      const pool = persistencePool();
      const alreadyPaid = pool
        ? (await pool.query<{ paid: boolean }>("SELECT EXISTS(SELECT 1 FROM player_transactions WHERE player_id = $1 AND reason = $2) AS paid", [player.id, reason])).rows[0]?.paid
        : (await transactionsFor(player.id)).some(tx => tx.reason === reason);
      if (alreadyPaid) continue;
      player.coins += prize;
      await recordTransaction(player, "coins", prize, reason);
      await saveProfile(player);
    }
    await notify(playerId, "tournament", title, body);
  }
}

// ---------------------------------------------------------------------------
// Lucky wheel (Phase 19)
// ---------------------------------------------------------------------------

/** Weighted prize table — weights are percentage points and must sum to 100. */
export const WHEEL_PRIZES = [
  { coins: 50, weight: 30 },
  { coins: 100, weight: 25 },
  { coins: 150, weight: 20 },
  { coins: 200, weight: 12 },
  { coins: 300, weight: 8 },
  { coins: 500, weight: 4 },
  { coins: 1000, weight: 1 },
] as const;

const WHEEL_TOTAL_WEIGHT = WHEEL_PRIZES.reduce((sum, prize) => sum + prize.weight, 0);

/** Tehran wall-clock day key (YYYY-MM-DD) — the wheel resets at local midnight. */
export function tehranDayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function dayAfter(dayKey: string): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

const wheelSpins = new Map<string, string>(); // playerId -> spinDate of last spin
const wheelHydrated = new Set<string>();

export type WheelView = {
  canSpin: boolean;
  lastSpinDate: string;
  nextSpinDate: string;
  prizes: Array<{ coins: number; weight: number }>;
  /** Phase 24: 2 for active VIP players, 1 otherwise. */
  vipMultiplier: number;
};

export async function wheelStateFor(player: Player): Promise<WheelView> {
  if (!wheelHydrated.has(player.id)) {
    const persisted = await findWheelSpin(player.id);
    if (persisted) wheelSpins.set(player.id, persisted.spinDate);
    wheelHydrated.add(player.id);
  }
  const today = tehranDayKey();
  const last = wheelSpins.get(player.id) ?? "";
  return {
    canSpin: last !== today,
    lastSpinDate: last,
    nextSpinDate: last === today ? dayAfter(today) : today,
    prizes: WHEEL_PRIZES.map((prize) => ({ coins: prize.coins, weight: prize.weight })),
    vipMultiplier: vipMultiplierFor(player),
  };
}

export async function spinWheel(
  player: Player,
): Promise<{ prizeCoins: number; coins: number; spinDate: string; vipMultiplier: number }> {
  // Hydrate any persisted claim before the synchronous check below.
  if (!wheelHydrated.has(player.id)) {
    const persisted = await findWheelSpin(player.id);
    if (persisted) wheelSpins.set(player.id, persisted.spinDate);
    wheelHydrated.add(player.id);
  }
  const today = tehranDayKey();
  // Synchronous check → claim: no await in between, so concurrent requests
  // can never both pass the once-per-day guard.
  if (wheelSpins.get(player.id) === today) {
    throw new Error("امروز چرخ شانس را چرخانده‌ای؛ فردا دوباره سراغش بیا.");
  }
  wheelSpins.set(player.id, today);

  let roll = randomInt(1, WHEEL_TOTAL_WEIGHT + 1);
  let prize = WHEEL_PRIZES[WHEEL_PRIZES.length - 1];
  for (const candidate of WHEEL_PRIZES) {
    roll -= candidate.weight;
    if (roll <= 0) {
      prize = candidate;
      break;
    }
  }
  // Phase 24: VIP doubles the credited prize (the base prize is recorded too).
  const multiplier = vipMultiplierFor(player);
  const credited = prize.coins * multiplier;
  player.coins += credited;
  await recordTransaction(player, "coins", credited, multiplier > 1 ? "چرخ شانس روزانه (دومیته VIP)" : "چرخ شانس روزانه");
  await saveWheelSpin({ playerId: player.id, spinDate: today, prizeCoins: credited });
  await saveProfile(player);
  return { prizeCoins: credited, coins: player.coins, spinDate: today, vipMultiplier: multiplier };
}

// ---------------------------------------------------------------------------
// Referral program (Phase 19)
// ---------------------------------------------------------------------------

export const REFERRAL_INVITEE_COINS = 250;
export const REFERRAL_REFERRER_COINS = 500;
export const REFERRAL_MILESTONES: Array<{ count: number; bonusCoins: number }> = [
  { count: 5, bonusCoins: 1000 },
  { count: 10, bonusCoins: 2500 },
  { count: 50, bonusCoins: 10000 },
];

type ReferralRow = { id: string; referrerId: string; inviteeId: string; createdAt: string };

const referralsCache = new HydratedMap<ReferralRow>(); // inviteeId -> row
const inFlightReferrals = new Set<string>(); // inviteeId -> redemption in progress

export type ReferralView = {
  code: string;
  referralCount: number;
  alreadyReferred: boolean;
  inviteeCoins: number;
  inviterCoins: number;
  milestones: Array<{ count: number; bonusCoins: number }>;
};

export async function referralStateFor(player: Player): Promise<ReferralView> {
  const persisted = await findReferralByInvitee(player.id);
  const alreadyReferred = referralsCache.has(player.id) || Boolean(persisted);
  return {
    code: player.referralCode || referralCodeFor(player.id),
    referralCount: await countReferralsOf(player.id),
    alreadyReferred,
    inviteeCoins: REFERRAL_INVITEE_COINS,
    inviterCoins: REFERRAL_REFERRER_COINS,
    milestones: REFERRAL_MILESTONES,
  };
}

async function countReferralsOf(referrerId: string): Promise<number> {
  const persisted = await countReferralsByReferrer(referrerId);
  let local = 0;
  for (const row of referralsCache.values()) if (row.referrerId === referrerId) local += 1;
  return Math.max(persisted, local);
}

export type ReferralRedemptionResult = {
  myCoins: number;
  inviterDisplayName: string;
  referralCount: number;
  milestoneBonusCoins: number;
};

export async function redeemReferral(
  player: Player,
  rawCode: string,
  /** Looks up the code owner, hydrating their profile if needed. */
  findReferrer: (code: string) => Promise<Player | null>,
  players: Player[],
): Promise<ReferralRedemptionResult> {
  const code = rawCode.trim().toUpperCase();
  if (!code) throw new Error("کد معرفی را وارد کن.");
  if (code === (player.referralCode || referralCodeFor(player.id))) {
    throw new Error("کد خودت را نمی‌توانی وارد کنی — کدت را برای دوستانت بفرست.");
  }
  // Two-phase dedupe. The in-flight set is the synchronous gate: a second
  // request for the same invitee while the first is still awaiting the
  // persistence check gets "in progress" instead of a definitive rejection
  // the first request might yet invalidate. referralsCache stays the
  // definitive claim and is only populated AFTER findReferralByInvitee
  // returns null. Two truly concurrent requests can never both pass the gate:
  // the set claim is synchronous, so the loser throws before any await.
  if (inFlightReferrals.has(player.id)) {
    throw new Error("درخواست در حال بررسی است؛ لطفاً صبر کن.");
  }
  if (referralsCache.has(player.id)) {
    throw new Error("هر بازیکن فقط یک بار می‌تواند کد معرفی بخورد.");
  }
  inFlightReferrals.add(player.id);
  try {
    const persisted = await findReferralByInvitee(player.id);
    if (persisted) {
      throw new Error("هر بازیکن فقط یک بار می‌تواند کد معرفی بخورد.");
    }
    const row: ReferralRow = {
      id: `ref-${Date.now()}-${randomInt(1, 1_000_000).toString(36)}`,
      referrerId: "",
      inviteeId: player.id,
      createdAt: new Date().toISOString(),
    };
    // Cached only once the persisted dedupe passed — a failed validation
    // (wrong code, etc.) must not poison a later retry with a fixed code.
    referralsCache.set(player.id, row);

    let referrer: Player | null = null;
    const inMemory = players.find((candidate) => !candidate.isBot && candidate.referralCode === code);
    if (inMemory) referrer = inMemory;
    else referrer = await findReferrer(code);
    if (!referrer || referrer.isBot) {
      throw new Error("چنین کد معرفی‌ای پیدا نشد.");
    }

    row.referrerId = referrer.id;
    player.coins += REFERRAL_INVITEE_COINS;
    await recordTransaction(player, "coins", REFERRAL_INVITEE_COINS, "پاداش کد معرفی دوست");
    referrer.coins += REFERRAL_REFERRER_COINS;
    await recordTransaction(referrer, "coins", REFERRAL_REFERRER_COINS, "معرفی بازیکن جدید");
    await saveReferral(row);

    const referralCount = await countReferralsOf(referrer.id);
    const milestone = REFERRAL_MILESTONES.find((entry) => entry.count === referralCount);
    let milestoneBonusCoins = 0;
    if (milestone) {
      milestoneBonusCoins = milestone.bonusCoins;
      referrer.coins += milestone.bonusCoins;
      await recordTransaction(
        referrer,
        "coins",
        milestone.bonusCoins,
        `پاداش ${referralCount} معرفی موفق`,
      );
    }
    await saveProfile(player);
    await saveProfile(referrer);
    await notify(
      referrer.id,
      "referral",
      "معرفی موفق!",
      `${player.displayName} با کد تو به بازی پیوست — ${REFERRAL_REFERRER_COINS} سکه گرفتی.`,
    );
    return {
      myCoins: player.coins,
      inviterDisplayName: referrer.displayName,
      referralCount,
      milestoneBonusCoins,
    };
  } catch (error) {
    // A failed validation (wrong code, already referred) must not leave a
    // stale cache entry blocking this invitee forever. Only this request can
    // hold the cache entry here — the in-flight gate guarantees single-flight
    // — so presence implies ownership.
    if (referralsCache.has(player.id)) referralsCache.delete(player.id);
    throw error;
  } finally {
    inFlightReferrals.delete(player.id);
  }
}
