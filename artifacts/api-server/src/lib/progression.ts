/**
 * Progression & social layer (Phase 5): achievements, daily missions,
 * notifications, match history, and friends.
 *
 * State lives in memory and is mirrored to PostgreSQL when DATABASE_URL is
 * configured, following the same pattern as the rest of the persistence layer.
 */
import type { Player } from "../auth/players";
import { recordTransaction, currentSeason } from "./economy";
import {
  deleteFriend,
  findWeeklyMissionProgress,
  saveWeeklyMissionProgress,
  saveProfile,
  findMissionProgress,
  listAchievements,
  listFriendIds,
  listInventory,
  listMatchRecords,
  countReferralsByReferrer,
  listPassClaims,
  listNotifications as listPersistedNotifications,
  markNotificationsRead as persistMarkRead,
  saveAchievement,
  saveFriend,
  saveMatchRecord,
  saveMissionProgress,
  saveNotification,
  loadMatchPlayLog,
  loadAchievementMetricsInputs,
  type AchievementMetricsInputs,
  type MatchRecordSnapshot,
  type ReplayPlaySnapshot,
} from "./persistence";
import { HydratedMap } from "./hydrated-map";
import { env } from "./env";
import { logger } from "./logger";

export type { MatchRecordSnapshot };

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------

export type AchievementDef = {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  target: number;
  metric:
    | "wins" | "koots" | "streak" | "level" | "matchWon" | "quickJoined" | "collector"
    // Phase 18 expansion
    | "handsPlayed" | "matchesPlayed"
    | "hakemCount" | "bestHakemStreak"
    | "perfectHands" | "perfectHakemHands" | "comebackWins" | "kootLosses"
    | "chatMessages" | "quickJoins" | "friends"
    | "nightHands" | "morningHands"
    | "roomsCreated" | "stakeWins" | "rankedMatches"
    | "partnerHandWins" | "coins" | "rating"
    | "seasonalYalda" | "seasonalNowruz"
    // Phase 27 expansion
    | "handsWon" | "hakemWins" | "tricksPlayed" | "quickPhrasesSent"
    | "trumpDel" | "trumpKhesht" | "trumpPik" | "trumpGishniz"
    | "trumpWinDel" | "trumpWinKhesht" | "trumpWinPik" | "trumpWinGishniz"
    | "referrals" | "passClaims"
    | "seasonalSpring" | "seasonalSummer" | "seasonalAutumn" | "seasonalWinter";
};

const BASE_ACHIEVEMENTS: AchievementDef[] = [
  { id: "first-win", title: "نخستین شاه‌کاری", description: "اولین بازی کامل (۷ دست) را ببر", rewardCoins: 500, target: 1, metric: "wins" },
  { id: "wins-10", title: "ده‌بردی", description: "مجموعاً ۱۰ بازی کامل ببر", rewardCoins: 700, target: 10, metric: "wins" },
  { id: "wins-25", title: "بیست‌وپنج", description: "مجموعاً ۲۵ بازی کامل ببر", rewardCoins: 1200, target: 25, metric: "wins" },
  { id: "koot", title: "کوت‌کار", description: "حریف را کوت کن — ۷ دست به صفر", rewardCoins: 1000, target: 1, metric: "koots" },
  { id: "streak-3", title: "سه‌تایی", description: "سه برد پشت سر هم", rewardCoins: 300, target: 3, metric: "streak" },
  { id: "level-5", title: "پنج به بالا", description: "به سطح ۵ برس", rewardCoins: 300, target: 5, metric: "level" },
  { id: "quick-start", title: "جان‌سفار", description: "برای اولین‌بار وارد صف بازی سریع شو", rewardCoins: 150, target: 1, metric: "quickJoined" },
  { id: "collector", title: "کلکسیونر", description: "۳ آیتم از فروشگاه بخر", rewardCoins: 250, target: 3, metric: "collector" },
  // --- Phase 18: Hakem-specific -----------------------------------------------
  { id: "hakem-first", title: "تاج‌گذاری", description: "برای اولین‌بار حاکم شو", rewardCoins: 150, target: 1, metric: "hakemCount" },
  { id: "hakem-10", title: "حاکم‌نشین", description: "مجموعاً ۱۰ دست حاکم باش", rewardCoins: 350, target: 10, metric: "hakemCount" },
  { id: "hakem-25", title: "آقای حکم", description: "مجموعاً ۲۵ دست حاکم باش", rewardCoins: 900, target: 25, metric: "hakemCount" },
  { id: "hakem-50", title: "سلطانِ حکم", description: "مجموعاً ۵۰ دست حاکم باش", rewardCoins: 2000, target: 50, metric: "hakemCount" },
  // --- Phase 18: Partner-specific ---------------------------------------------
  { id: "partner-5", title: "هم‌بازیِ ثابت", description: "با یک هم‌بازی ۵ دست ببر", rewardCoins: 300, target: 5, metric: "partnerHandWins" },
  { id: "partner-15", title: "زوجِ هماهنگ", description: "با یک هم‌بازی ۱۵ دست ببر", rewardCoins: 700, target: 15, metric: "partnerHandWins" },
  { id: "partner-40", title: "قرابتِ همیشگی", description: "با یک هم‌بازی ۴۰ دست ببر", rewardCoins: 1500, target: 40, metric: "partnerHandWins" },
  // --- Phase 18: Seasonal ------------------------------------------------------
  { id: "yalda", title: "شب‌نشینِ یلدا", description: "در هفته‌ی شب یلدا بازی کن", rewardCoins: 600, target: 1, metric: "seasonalYalda" },
  { id: "nowruz", title: "نوروزخوان", description: "در هفته‌ی نوروز بازی کن", rewardCoins: 600, target: 1, metric: "seasonalNowruz" },
  // --- Phase 18: Rare hands ----------------------------------------------------
  { id: "perfect-hand", title: "دستِ بی‌نقص", description: "یک دست را ۷–۰ ببر", rewardCoins: 700, target: 1, metric: "perfectHands" },
  { id: "perfect-5", title: "هفت‌سنگ", description: "۵ دست را ۷–۰ ببر", rewardCoins: 1800, target: 5, metric: "perfectHands" },
  { id: "perfect-hakem-hand", title: "حکمِ بی‌نقص", description: "به‌عنوان حاکم، دستی را ۷–۰ ببر", rewardCoins: 1000, target: 1, metric: "perfectHakemHands" },
  { id: "comeback", title: "شیرِ برگشت", description: "بازی را ببر آن‌گاه که ۳–۰ عقب بودی", rewardCoins: 1200, target: 1, metric: "comebackWins" },
  { id: "kooted", title: "تلخ‌کوت", description: "یک بار کوت شو — سوغاتش سکه است", rewardCoins: 150, target: 1, metric: "kootLosses" },
  // --- Phase 18: Grind ---------------------------------------------------------
  { id: "hands-50", title: "پنجاه‌دستی", description: "مجموعاً ۵۰ دست بازی کن", rewardCoins: 250, target: 50, metric: "handsPlayed" },
  { id: "hands-250", title: "کارِ حکم", description: "مجموعاً ۲۵۰ دست بازی کن", rewardCoins: 700, target: 250, metric: "handsPlayed" },
  { id: "hands-1000", title: "هزاردست", description: "مجموعاً ۱۰۰۰ دست بازی کن", rewardCoins: 2500, target: 1000, metric: "handsPlayed" },
  { id: "matches-1", title: "بازیِ کامل", description: "اولین بازی کامل را تا آخر بازی کن", rewardCoins: 150, target: 1, metric: "matchesPlayed" },
  { id: "matches-25", title: "خوش‌عادت", description: "۲۵ بازی کامل انجام بده", rewardCoins: 900, target: 25, metric: "matchesPlayed" },
  { id: "matches-100", title: "کهنه‌کارِ میز", description: "۱۰۰ بازی کامل انجام بده", rewardCoins: 2500, target: 100, metric: "matchesPlayed" },
  // --- Phase 18: Wins / streak / koot tiers ------------------------------------
  { id: "wins-50", title: "نیم‌قرنِ برد", description: "مجموعاً ۵۰ بازی کامل ببر", rewardCoins: 2000, target: 50, metric: "wins" },
  { id: "wins-100", title: "صدبردی", description: "مجموعاً ۱۰۰ بازی کامل ببر", rewardCoins: 5000, target: 100, metric: "wins" },
  { id: "streak-5", title: "پنج‌پیاپی", description: "۵ برد پشت سر هم", rewardCoins: 500, target: 5, metric: "streak" },
  { id: "streak-10", title: "ده‌پیاپی", description: "۱۰ برد پشت سر هم", rewardCoins: 1200, target: 10, metric: "streak" },
  { id: "koot-5", title: "کوت‌کارِ حرفه‌ای", description: "۵ بار حریف را کوت کن", rewardCoins: 1500, target: 5, metric: "koots" },
  { id: "koot-10", title: "پادشاهِ کوت", description: "۱۰ بار حریف را کوت کن", rewardCoins: 3000, target: 10, metric: "koots" },
  // --- Phase 18: Level / rating ------------------------------------------------
  { id: "level-10", title: "ده‌به‌بالا", description: "به سطح ۱۰ برس", rewardCoins: 400, target: 10, metric: "level" },
  { id: "level-25", title: "بیست‌وپنج‌به‌بالا", description: "به سطح ۲۵ برس", rewardCoins: 1500, target: 25, metric: "level" },
  { id: "rating-1200", title: "ستاره‌ی صعود", description: "به امتیاز ۱۲۰۰ برس", rewardCoins: 400, target: 1200, metric: "rating" },
  { id: "rating-1500", title: "قدرتمندِ میز", description: "به امتیاز ۱۵۰۰ برس", rewardCoins: 1000, target: 1500, metric: "rating" },
  // --- Phase 18: Social --------------------------------------------------------
  { id: "chat-50", title: "چله‌زبان", description: "مجموعاً ۵۰ پیام در چت میز بفرست", rewardCoins: 300, target: 50, metric: "chatMessages" },
  { id: "chat-250", title: "حکم‌گفتگو", description: "مجموعاً ۲۵۰ پیام در چت میز بفرست", rewardCoins: 800, target: 250, metric: "chatMessages" },
  { id: "friends-3", title: "رفیق‌بابا", description: "۳ دوست اضافه کن", rewardCoins: 400, target: 3, metric: "friends" },
  { id: "friends-10", title: "محفل‌دار", description: "۱۰ دوست اضافه کن", rewardCoins: 1200, target: 10, metric: "friends" },
  // --- Phase 18: Economy / modes ----------------------------------------------
  { id: "coins-5000", title: "انبارِ سکه", description: "یک‌جا ۵۰۰۰ سکه داشته باش", rewardCoins: 500, target: 5000, metric: "coins" },
  { id: "collector-10", title: "کلکسیونرِ بزرگ", description: "۱۰ آیتم از فروشگاه بخر", rewardCoins: 800, target: 10, metric: "collector" },
  { id: "quick-10", title: "صف‌شکن", description: "۱۰ بار وارد صف بازی سریع شو", rewardCoins: 600, target: 10, metric: "quickJoins" },
  { id: "night-owl", title: "جغدِ شب", description: "بین نیمه‌شب تا ۵ صبح دستی بازی کن", rewardCoins: 300, target: 1, metric: "nightHands" },
  { id: "early-bird", title: "سحربلد", description: "بین ۵ تا ۸ صبح دستی بازی کن", rewardCoins: 300, target: 1, metric: "morningHands" },
  { id: "host-10", title: "میزدار", description: "مجموعاً ۱۰ میز بچین", rewardCoins: 400, target: 10, metric: "roomsCreated" },
  { id: "stake-5", title: "شرط‌باز", description: "۵ بازی شرط‌دار ببر", rewardCoins: 700, target: 5, metric: "stakeWins" },
  { id: "ranked-10", title: "رقابتی‌کار", description: "۱۰ بازی رتبه‌دار بازی کن", rewardCoins: 700, target: 10, metric: "rankedMatches" },
];

// ---------------------------------------------------------------------------
// Phase 27: systematic variants. Instead of hand-authoring 200 unique ideas,
// dense tier ladders over existing metrics + per-suit trump families +
// per-season families expand the catalog past 200 definitions.
// ---------------------------------------------------------------------------

const faNum = (value: number): string => value.toLocaleString("fa-IR");

type TierFamily = {
  metric: AchievementDef["metric"];
  prefix: string;
  label: string;
  action: string;
  baseReward: number;
  targets: number[];
};

const TIER_FAMILIES: TierFamily[] = [
  { metric: "wins", prefix: "wins", label: "برد", action: "بازی کامل ببر", baseReward: 500, targets: [150, 200, 250, 300, 500, 750, 1000] },
  { metric: "handsPlayed", prefix: "hands", label: "دست", action: "دست بازی کن", baseReward: 250, targets: [500, 1500, 2500, 5000, 7500, 10000] },
  { metric: "handsWon", prefix: "hands-won", label: "دستِ برده", action: "دست ببر", baseReward: 300, targets: [25, 100, 250, 500, 1000, 2500, 5000] },
  { metric: "matchesPlayed", prefix: "matches", label: "بازیِ کامل", action: "بازی کامل انجام بده", baseReward: 450, targets: [250, 500, 1000, 2000] },
  { metric: "hakemCount", prefix: "hakem", label: "حاکمی", action: "دست حاکم باش", baseReward: 300, targets: [100, 250, 500, 1000] },
  { metric: "bestHakemStreak", prefix: "hakem-streak", label: "حاکمِ پیاپی", action: "دست پشت سر هم حاکم باش", baseReward: 400, targets: [3, 5, 10, 20] },
  { metric: "hakemWins", prefix: "hakem-win", label: "حکمِ برنده", action: "دستِ حاکمی ببر", baseReward: 350, targets: [25, 50, 100, 250] },
  { metric: "streak", prefix: "streak", label: "بردِ پیاپی", action: "برد پشت سر هم بگیر", baseReward: 300, targets: [15, 20, 30, 50] },
  { metric: "koots", prefix: "koot", label: "کوت", action: "بار حریف را کوت کن", baseReward: 500, targets: [25, 50, 100, 250] },
  { metric: "level", prefix: "level", label: "سطح", action: "به این سطح برس", baseReward: 400, targets: [50, 75, 100, 150] },
  { metric: "rating", prefix: "rating", label: "امتیاز", action: "به این امتیاز برس", baseReward: 300, targets: [1800, 2000, 2200, 2500] },
  { metric: "chatMessages", prefix: "chat", label: "پیام", action: "پیام در چت میز بفرست", baseReward: 250, targets: [500, 1000, 2500, 5000] },
  { metric: "friends", prefix: "friends", label: "دوست", action: "دوست اضافه کن", baseReward: 300, targets: [25, 50, 100, 200] },
  { metric: "quickJoins", prefix: "quick", label: "صفوِ سریع", action: "بار وارد صف بازی سریع شو", baseReward: 250, targets: [25, 50, 100, 250] },
  { metric: "quickPhrasesSent", prefix: "phrases", label: "جملهِ سریع", action: "جملهِ سریع در چت بفرست", baseReward: 150, targets: [10, 50, 250] },
  { metric: "collector", prefix: "collector", label: "آیتم", action: "آیتم از فروشگاه خرید", baseReward: 250, targets: [25, 50, 75, 100] },
  { metric: "roomsCreated", prefix: "host", label: "میزِ چیده", action: "میز بچین", baseReward: 250, targets: [50, 100, 250, 500] },
  { metric: "stakeWins", prefix: "stake", label: "شرطِ برده", action: "بازی شرطّدار ببر", baseReward: 300, targets: [25, 50, 100, 250] },
  { metric: "rankedMatches", prefix: "ranked", label: "بازیِ رتبهّدار", action: "بازی رتبهّدار بازی کن", baseReward: 300, targets: [25, 50, 100, 250, 500] },
  { metric: "perfectHands", prefix: "perfect", label: "دستِ بیّنقص", action: "دست را ۷ذ0 ببر", baseReward: 500, targets: [15, 30, 50, 100] },
  { metric: "perfectHakemHands", prefix: "perfect-hakem", label: "حکمِ بیّنقص", action: "دستِ حاکمی را ۷ذ0 ببر", baseReward: 500, targets: [10, 25, 50, 100] },
  { metric: "comebackWins", prefix: "comeback", label: "بازگشت", action: "بازی را از ۳ذ0 عقب ببر", baseReward: 400, targets: [10, 25, 50, 100] },
  { metric: "kootLosses", prefix: "kooted", label: "کوتّشده", action: "بار کوت شو", baseReward: 100, targets: [10, 25, 50, 100] },
  { metric: "partnerHandWins", prefix: "partner", label: "همّدستی", action: "دست با یک همّبازی ببر", baseReward: 250, targets: [75, 150, 300, 500] },
  { metric: "tricksPlayed", prefix: "tricks", label: "بیلِ بازی", action: "بیل بازی کن", baseReward: 200, targets: [500, 2500, 10000, 25000] },
  { metric: "nightHands", prefix: "night", label: "دستِ شب", action: "دست در دل شب بازی کن", baseReward: 200, targets: [10, 50, 100] },
  { metric: "morningHands", prefix: "morning", label: "دستِ سحر", action: "دست سپیدهّدم بازی کن", baseReward: 200, targets: [10, 50, 100] },
  { metric: "referrals", prefix: "referrals", label: "دعوت", action: "بازیکن به میدان دعوت کن", baseReward: 400, targets: [3, 10, 25] },
  { metric: "passClaims", prefix: "pass", label: "جایزهِ گذر", action: "جایزه از گذر فصل بردار", baseReward: 300, targets: [5, 10, 18] },
  { metric: "coins", prefix: "coins", label: "سکه", action: "سکه یکّجا داشته باش", baseReward: 400, targets: [10000, 25000, 50000] },
];

const SUIT_FAMILIES: Array<{
  key: string;
  fa: string;
  metric: AchievementDef["metric"];
  winMetric: AchievementDef["metric"];
}> = [
  { key: "del", fa: "دل", metric: "trumpDel", winMetric: "trumpWinDel" },
  { key: "khesht", fa: "خشت", metric: "trumpKhesht", winMetric: "trumpWinKhesht" },
  { key: "pik", fa: "پیک", metric: "trumpPik", winMetric: "trumpWinPik" },
  { key: "gishniz", fa: "گشنیز", metric: "trumpGishniz", winMetric: "trumpWinGishniz" },
];

const VARIANT_DEFS: AchievementDef[] = [
  // tier ladders: id <prefix>-<target>, title «<n> <label>»
  ...TIER_FAMILIES.flatMap((family) =>
    family.targets.map((target, index) => ({
      id: `${family.prefix}-${target}`,
      title: `${faNum(target)} ${family.label}`,
      description: `مجموعاً ${faNum(target)} ${family.action}`,
      rewardCoins: Math.min(5000, family.baseReward * (index + 1)),
      target,
      metric: family.metric,
    })),
  ),
  // per-suit trump declarations (hakem picks the suit)
  ...SUIT_FAMILIES.flatMap((suit) =>
    [5, 25, 100].map((target, index) => ({
      id: `trump-${suit.key}-${target}`,
      title: `حکمِ ${suit.fa}`,
      description: `${faNum(target)} بار ${suit.fa} را حکم کن`,
      rewardCoins: Math.min(5000, 300 * (index + 1)),
      target,
      metric: suit.metric,
    })),
  ),
  // per-suit trump hand wins
  ...SUIT_FAMILIES.flatMap((suit) =>
    [10, 50, 200].map((target, index) => ({
      id: `trump-win-${suit.key}-${target}`,
      title: `برنده با ${suit.fa}`,
      description: `${faNum(target)} دست با حکمِ ${suit.fa} ببر`,
      rewardCoins: Math.min(5000, 350 * (index + 1)),
      target,
      metric: suit.winMetric,
    })),
  ),
  // per-season families (Tehran calendar, approximate Gregorian months)
  { id: "season-spring", title: "باغِ بهار", description: "در بهار دستی بازی کن", rewardCoins: 400, target: 1, metric: "seasonalSpring" },
  { id: "season-summer", title: "تابستانّکَش", description: "در تابستان دستی بازی کن", rewardCoins: 400, target: 1, metric: "seasonalSummer" },
  { id: "season-autumn", title: "پاییزپُس", description: "در پاییز دستی بازی کن", rewardCoins: 400, target: 1, metric: "seasonalAutumn" },
  { id: "season-winter", title: "زمستانّنشین", description: "در زمستان دستی بازی کن", rewardCoins: 400, target: 1, metric: "seasonalWinter" },
];

export const ACHIEVEMENTS: AchievementDef[] = [...BASE_ACHIEVEMENTS, ...VARIANT_DEFS];

// A duplicate id would silently double-unlock rewards — fail fast instead.
if (new Set(ACHIEVEMENTS.map((def) => def.id)).size !== ACHIEVEMENTS.length) {
  const seen = new Set<string>();
  const dupes = ACHIEVEMENTS.filter((def) => (seen.has(def.id) ? true : (seen.add(def.id), false))).map((def) => def.id);
  throw new Error(`duplicate achievement ids: ${dupes.join(", ")}`);
}

const unlockedCache = new HydratedMap<Map<string, string>>();

async function achievementCache(playerId: string): Promise<Map<string, string>> {
  const cache = await unlockedCache.getOrHydrate(playerId, async () => {
    const hydrated = new Map<string, string>();
    const persisted = await listAchievements(playerId);
    for (const row of persisted) hydrated.set(row.achievementId, row.unlockedAt);
    return hydrated;
  });
  return cache ?? new Map();
}

export async function achievementsFor(player: Player): Promise<Array<AchievementDef & { unlocked: boolean; unlockedAt: string | null; progress: number }>> {
  const cache = await achievementCache(player.id);
  const progressByMetric = await currentMetrics(player);
  return ACHIEVEMENTS.map((def) => {
    const unlockedAt = cache.get(def.id) ?? null;
    return {
      ...def,
      unlocked: !!unlockedAt,
      unlockedAt,
      progress: Math.min(def.target, progressByMetric[def.metric] ?? 0),
    };
  });
}

/** Phase 27: collection % for the profile card — cheap, no metric
 * evaluation needed because unlock state is exactly the persisted cache. */
export async function achievementStats(playerId: string): Promise<{ unlocked: number; total: number; percent: number }> {
  const cache = await achievementCache(playerId);
  const total = ACHIEVEMENTS.length;
  const unlocked = cache.size;
  return {
    unlocked,
    total,
    percent: total === 0 ? 0 : Math.round((unlocked / total) * 1000) / 10,
  };
}

/** Tehran wall-clock helpers (Phase 18 seasonal & time-of-day achievements). */
export function tehranNow(): { month: number; day: number; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { month: get("month"), day: get("day"), hour: get("hour") % 24 };
}

/** Yalda week: the seven days around شب یلدا (Dec 20–21). */
export function isYaldaWeek(now = tehranNow()): boolean {
  return now.month === 12 && now.day >= 17 && now.day <= 23;
}

/** Nowruz week: the seven days around the vernal equinox (Mar 20–21). */
export function isNowruzWeek(now = tehranNow()): boolean {
  return now.month === 3 && now.day >= 18 && now.day <= 24;
}

async function currentMetrics(
  player: Player,
  flags: { matchWon?: boolean; quickJoined?: boolean; inventoryCount?: number } = {},
  preloaded?: AchievementMetricsInputs,
): Promise<Record<string, number>> {
  // OPT-4 (PERF-002): settlement paths (settleHand/settleMatch) pass counts
  // pre-loaded for all seats in one batched round-trip; every other caller
  // still loads the same four counts per player here. The values are
  // identical either way (verified in scripts/test-opt4-batch-metrics.mjs).
  const owned =
    flags.inventoryCount ?? preloaded?.inventoryCount ?? (await listInventory(player.id)).length;
  const friendCount = preloaded?.friendCount ?? (await listFriendIds(player.id)).length;
  const referralCount = preloaded?.referralCount ?? (await countReferralsByReferrer(player.id));
  const passClaimCount =
    preloaded?.passClaimCount ?? (await listPassClaims(player.id, currentSeason().id)).length;
  const partnerWins = Object.values(player.partnerHandWins ?? {});
  const clock = tehranNow();
  return {
    wins: player.wins,
    koots: player.koots,
    streak: player.streak,
    level: player.level,
    matchWon: flags.matchWon ? 1 : 0,
    quickJoined: flags.quickJoined ? 1 : 0,
    collector: Math.max(0, owned - 1), // welcome gift frame does not count
    // Phase 18
    handsPlayed: player.handsPlayed ?? 0,
    matchesPlayed: player.matchesPlayed ?? 0,
    hakemCount: player.hakemCount ?? 0,
    bestHakemStreak: player.bestHakemStreak ?? 0,
    perfectHands: player.perfectHands ?? 0,
    perfectHakemHands: player.perfectHakemHands ?? 0,
    comebackWins: player.comebackWins ?? 0,
    kootLosses: player.kootLosses ?? 0,
    chatMessages: player.chatMessages ?? 0,
    quickJoins: player.quickJoins ?? 0,
    friends: friendCount,
    nightHands: player.nightHands ?? 0,
    morningHands: player.morningHands ?? 0,
    roomsCreated: player.roomsCreated ?? 0,
    stakeWins: player.stakeWins ?? 0,
    rankedMatches: player.rankedMatches ?? 0,
    partnerHandWins: partnerWins.length ? Math.max(...partnerWins) : 0,
    coins: player.coins,
    rating: player.rating,
    // Seasonal progress is only visible during the window itself
    seasonalYalda: isYaldaWeek(clock) ? 1 : 0,
    seasonalNowruz: isNowruzWeek(clock) ? 1 : 0,
    // Phase 27 counters
    handsWon: player.handsWon ?? 0,
    hakemWins: player.hakemWins ?? 0,
    tricksPlayed: player.tricksPlayed ?? 0,
    quickPhrasesSent: player.quickPhrasesSent ?? 0,
    trumpDel: player.trumpDeclarations?.["دل"] ?? 0,
    trumpKhesht: player.trumpDeclarations?.["خشت"] ?? 0,
    trumpPik: player.trumpDeclarations?.["پیک"] ?? 0,
    trumpGishniz: player.trumpDeclarations?.["گشنیز"] ?? 0,
    trumpWinDel: player.trumpHandWins?.["دل"] ?? 0,
    trumpWinKhesht: player.trumpHandWins?.["خشت"] ?? 0,
    trumpWinPik: player.trumpHandWins?.["پیک"] ?? 0,
    trumpWinGishniz: player.trumpHandWins?.["گشنیز"] ?? 0,
    referrals: referralCount,
    passClaims: passClaimCount,
    seasonalSpring: clock.month >= 3 && clock.month <= 5 ? 1 : 0,
    seasonalSummer: clock.month >= 6 && clock.month <= 8 ? 1 : 0,
    seasonalAutumn: clock.month >= 9 && clock.month <= 11 ? 1 : 0,
    seasonalWinter: clock.month === 12 || clock.month <= 2 ? 1 : 0,
  };
}

/**
 * Unlock every achievement the player now qualifies for; returns newly
 * unlocked defs. `preloaded` (OPT-4/PERF-002) carries the four DB counts
 * batch-loaded for a whole settlement in one round-trip; without it the
 * per-player fallback path loads them individually (non-settlement callers).
 */
export async function evaluateAchievements(
  player: Player,
  flags: { matchWon?: boolean; quickJoined?: boolean } = {},
  preloaded?: AchievementMetricsInputs,
): Promise<AchievementDef[]> {
  const cache = await achievementCache(player.id);
  const metrics = await currentMetrics(player, flags, preloaded);
  const newly: AchievementDef[] = [];
  for (const def of ACHIEVEMENTS) {
    if (cache.has(def.id)) continue;
    if ((metrics[def.metric] ?? 0) >= def.target) {
      const at = new Date().toISOString();
      cache.set(def.id, at);
      await saveAchievement(player.id, def.id);
      player.coins += def.rewardCoins;
      await recordTransaction(player, "coins", def.rewardCoins, `دستاورد: ${def.title}`);
      await notify(player.id, "achievement", `دستاورد باز شد: ${def.title}`, `${def.description} · +${def.rewardCoins} سکه`);
      newly.push(def);
    }
  }
  if (newly.length > 0) {
    await saveProfile(player);
  }
  return newly;
}

// ---------------------------------------------------------------------------
// Daily missions
// ---------------------------------------------------------------------------

export type MissionDef = {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardCoins: number;
  event: "handWon" | "trickPlayed" | "chatSent" | "matchWon" | "quickJoined";
};

export const MISSION_POOL: MissionDef[] = [
  { id: "win-hands-2", title: "دو دست طلایی", description: "امروز دو دست ببر", target: 2, rewardCoins: 250, event: "handWon" },
  { id: "tricks-30", title: "سی برگ", description: "امروز ۳۰ برگ بازی کن", target: 30, rewardCoins: 200, event: "trickPlayed" },
  { id: "chat-5", title: "حواس جمع", description: "امروز ۵ پیام در میزها بفرست", target: 5, rewardCoins: 150, event: "chatSent" },
  { id: "match-1", title: "یک شاه‌کاری", description: "امروز یک بازی کامل ببر", target: 1, rewardCoins: 500, event: "matchWon" },
  { id: "quick-1", title: "تندپا", description: "امروز وارد صف بازی سریع شو", target: 1, rewardCoins: 150, event: "quickJoined" },
];

export type MissionState = {
  date: string;
  progress: Record<string, number>;
  claimed: string[];
};

const missionStates = new Map<string, MissionState>();

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function hash(input: string): number {
  let value = 0;
  for (let i = 0; i < input.length; i += 1) {
    value = (value * 31 + input.charCodeAt(i)) % 100000;
  }
  return value;
}

function missionsFor(playerId: string, date: string): MissionDef[] {
  const seed = hash(`${playerId}:${date}`);
  return [0, 1, 2].map((i) => MISSION_POOL[(seed + i * 7) % MISSION_POOL.length]).filter(
    (mission, index, all) => all.findIndex((candidate) => candidate.id === mission.id) === index,
  );
}

async function missionState(playerId: string): Promise<MissionState> {
  const cached = missionStates.get(playerId);
  const today = todayKey();
  if (cached && cached.date === today) return cached;
  const persisted = await findMissionProgress(playerId);
  let state: MissionState;
  if (persisted && persisted.date === today && !cached) {
    state = { date: today, progress: persisted.progress, claimed: Object.keys(persisted.progress).filter((key) => key.endsWith(":claimed")).map((key) => key.replace(":claimed", "")) };
  } else {
    state = { date: today, progress: {}, claimed: [] };
  }
  missionStates.set(playerId, state);
  return state;
}

export async function dailyMissions(playerId: string): Promise<MissionState & { defs: MissionDef[] }> {
  const state = await missionState(playerId);
  return { ...state, defs: missionsFor(playerId, state.date) };
}

export type MissionEvent = MissionDef["event"];

export async function trackMission(
  playerId: string,
  event: MissionEvent,
  amount = 1,
): Promise<void> {
  await trackWeeklyMission(playerId, event, amount);
  const state = await missionState(playerId);
  const defs = missionsFor(playerId, state.date);
  for (const def of defs) {
    if (def.event !== event || state.claimed.includes(def.id)) continue;
    const before = state.progress[def.id] ?? 0;
    const after = Math.min(def.target, before + amount);
    state.progress[def.id] = after;
    if (before < def.target && after >= def.target) {
      await notify(playerId, "mission", `مأموریت کامل شد: ${def.title}`, `${def.description} · پاداشش در صفحه‌ی پروفایل آماده است.`);
    }
  }
  await saveMissionProgress({
    playerId,
    date: state.date,
    progress: { ...state.progress, ...Object.fromEntries(state.claimed.map((id) => [`${id}:claimed`, 1])) },
  });
}

export async function claimMission(
  player: Player,
  missionId: string,
): Promise<MissionDef & { progress: number; claimed: boolean; done: boolean }> {
  const state = await missionState(player.id);
  const def = missionsFor(player.id, state.date).find((mission) => mission.id === missionId);
  if (!def) throw new Error("Mission not found");
  if (state.claimed.includes(missionId)) throw new Error("Mission reward already claimed");
  const progress = state.progress[missionId] ?? 0;
  if (progress < def.target) throw new Error("Mission is not complete yet");
  state.claimed.push(missionId);
  player.coins += def.rewardCoins;
  await recordTransaction(player, "coins", def.rewardCoins, `مأموریت روزانه: ${def.title}`);
  await saveProfile(player);
  await saveMissionProgress({
    playerId: player.id,
    date: state.date,
    progress: { ...state.progress, ...Object.fromEntries(state.claimed.map((id) => [`${id}:claimed`, 1])) },
  });
  return { ...def, progress: def.target, claimed: true, done: true };
}

// ---------------------------------------------------------------------------
// Weekly missions (Phase 6)
// ---------------------------------------------------------------------------

export const WEEKLY_MISSION_POOL: MissionDef[] = [
  { id: "w-hands-8", title: "هشت‌دستی", description: "این هفته ۸ دست ببر", target: 8, rewardCoins: 900, event: "handWon" },
  { id: "w-tricks-120", title: "صدوبیست برگ", description: "این هفته ۱۲۰ برگ بازی کن", target: 120, rewardCoins: 700, event: "trickPlayed" },
  { id: "w-match-3", title: "سه شاه‌کاری", description: "این هفته ۳ بازی کامل ببر", target: 3, rewardCoins: 1500, event: "matchWon" },
  { id: "w-quick-3", title: "تندپای هفته", description: "این هفته ۳ بار وارد صف بازی سریع شو", target: 3, rewardCoins: 600, event: "quickJoined" },
  { id: "w-chat-20", title: "بیست‌گفتا", description: "این هفته ۲۰ پیام در میزها بفرست", target: 20, rewardCoins: 500, event: "chatSent" },
];

export type WeeklyMissionState = MissionState & { week: string };

const weeklyStates = new Map<string, WeeklyMissionState>();

function weekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function weeklyMissionsFor(playerId: string, week: string): MissionDef[] {
  const seed = hash(`${playerId}:${week}`);
  return [0, 1, 2].map((i) => WEEKLY_MISSION_POOL[(seed + i * 3) % WEEKLY_MISSION_POOL.length]).filter(
    (mission, index, all) => all.findIndex((candidate) => candidate.id === mission.id) === index,
  );
}

async function weeklyState(playerId: string): Promise<WeeklyMissionState> {
  const week = weekKey();
  const cached = weeklyStates.get(playerId);
  if (cached && cached.date === week) return cached;
  const persisted = cached ? null : await findWeeklyMissionProgress(playerId);
  const state: WeeklyMissionState =
    persisted && persisted.week === week
      ? {
          date: week,
          week,
          progress: persisted.progress,
          claimed: Object.keys(persisted.progress)
            .filter((key) => key.endsWith(":claimed"))
            .map((key) => key.replace(":claimed", "")),
        }
      : { date: week, week, progress: {}, claimed: [] };
  weeklyStates.set(playerId, state);
  return state;
}

export async function weeklyMissions(playerId: string): Promise<WeeklyMissionState & { defs: MissionDef[] }> {
  const state = await weeklyState(playerId);
  return { ...state, defs: weeklyMissionsFor(playerId, state.week) };
}

async function trackWeeklyMission(playerId: string, event: MissionEvent, amount: number): Promise<void> {
  const state = await weeklyState(playerId);
  const defs = weeklyMissionsFor(playerId, state.week);
  for (const def of defs) {
    if (def.event !== event || state.claimed.includes(def.id)) continue;
    const before = state.progress[def.id] ?? 0;
    const after = Math.min(def.target, before + amount);
    state.progress[def.id] = after;
    if (before < def.target && after >= def.target) {
      await notify(playerId, "mission", `مأموریت هفتگی کامل شد: ${def.title}`, `${def.description} · پاداشش در صفحه‌ی پروفایل آماده است.`);
    }
  }
  await saveWeeklyMissionProgress({
    playerId,
    week: state.week,
    progress: { ...state.progress, ...Object.fromEntries(state.claimed.map((id) => [`${id}:claimed`, 1])) },
  });
}

export async function claimWeeklyMission(
  player: Player,
  missionId: string,
): Promise<MissionDef & { progress: number; claimed: boolean; done: boolean }> {
  const state = await weeklyState(player.id);
  const def = weeklyMissionsFor(player.id, state.week).find((mission) => mission.id === missionId);
  if (!def) throw new Error("Mission not found");
  if (state.claimed.includes(missionId)) throw new Error("Mission reward already claimed");
  const progress = state.progress[missionId] ?? 0;
  if (progress < def.target) throw new Error("Mission is not complete yet");
  state.claimed.push(missionId);
  player.coins += def.rewardCoins;
  await recordTransaction(player, "coins", def.rewardCoins, `مأموریت هفتگی: ${def.title}`);
  await saveProfile(player);
  await saveWeeklyMissionProgress({
    playerId: player.id,
    week: state.week,
    progress: { ...state.progress, ...Object.fromEntries(state.claimed.map((id) => [`${id}:claimed`, 1])) },
  });
  return { ...def, progress: def.target, claimed: true, done: true };
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export type NotificationEntry = {
  id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
};

const notificationCache = new Map<string, NotificationEntry[]>();
const hydrated = new Set<string>();

export async function notify(
  playerId: string,
  type: string,
  title: string,
  body = "",
): Promise<void> {
  const entry: NotificationEntry = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    title,
    body,
    read: false,
    createdAt: new Date().toISOString(),
  };
  const list = notificationCache.get(playerId) ?? [];
  list.unshift(entry);
  if (list.length > 30) list.length = 30;
  notificationCache.set(playerId, list);
  await saveNotification({
    id: entry.id,
    playerId,
    type,
    title,
    body,
    createdAt: entry.createdAt,
    readAt: null,
  });
}

export async function notificationsFor(playerId: string): Promise<NotificationEntry[]> {
  if (!hydrated.has(playerId)) {
    const persisted = await listPersistedNotifications(playerId);
    const seen = new Set<string>();
    const merged = [...(notificationCache.get(playerId) ?? []), ...persisted.map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      read: !!row.readAt,
      createdAt: row.createdAt,
    }))];
    const list = merged.filter((entry) => (seen.has(entry.id) ? false : (seen.add(entry.id), true)));
    list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    notificationCache.set(playerId, list);
    hydrated.add(playerId);
  }
  return notificationCache.get(playerId) ?? [];
}

export async function markNotificationsRead(playerId: string): Promise<void> {
  for (const entry of notificationCache.get(playerId) ?? []) entry.read = true;
  await persistMarkRead(playerId);
}

// ---------------------------------------------------------------------------
// Match history
// ---------------------------------------------------------------------------

const matchRecordCache: MatchRecordSnapshot[] = [];
let matchRecordsHydrated = false;

/** Find one match record by record id, table id, or room code (newest first). */
export async function findMatchRecord(matchId: string): Promise<MatchRecordSnapshot | null> {
  const history = await matchHistory();
  return (
    history.find((record) => record.id === matchId) ??
    history.find((record) => record.tableId === matchId) ??
    history.find((record) => record.code === matchId) ??
    null
  );
}

// OPT-2 / DB-004: the list path no longer carries play_log (DB-005), so
// replay fetches it per record. The read-time cap keeps pathological logs
// bounded: one WARN per match id, truncated to the LAST cap plays (the
// endgame matters more than the opening). Write time is untouched.
const playLogCapWarned = new Set<string>();

export function capPlayLog(matchRecordId: string, plays: ReplayPlaySnapshot[]): ReplayPlaySnapshot[] {
  const cap = env.playLogCap;
  if (plays.length <= cap) return plays;
  if (!playLogCapWarned.has(matchRecordId)) {
    playLogCapWarned.add(matchRecordId);
    logger.warn(
      { matchRecordId, entries: plays.length, cap },
      "play_log exceeds read-time cap — truncating to the last cap plays",
    );
  }
  return plays.slice(-cap);
}

/** Replay play_log: the persisted copy by PK, falling back to the live
 * in-memory snapshot when the DB is off or the record has no row yet. */
export async function matchPlayLogFor(record: MatchRecordSnapshot): Promise<ReplayPlaySnapshot[]> {
  const persisted = await loadMatchPlayLog(record.id);
  return capPlayLog(record.id, persisted ?? record.playLog ?? []);
}

async function matchHistory(): Promise<MatchRecordSnapshot[]> {
  if (!matchRecordsHydrated) {
    const persisted = await listMatchRecords(200);
    for (const row of persisted) {
      if (!matchRecordCache.some((item) => item.id === row.id)) matchRecordCache.push(row);
    }
    matchRecordsHydrated = true;
  }
  return [...matchRecordCache].sort((a, b) => (a.playedAt < b.playedAt ? 1 : -1));
}

export async function recordMatch(snapshot: MatchRecordSnapshot): Promise<void> {
  if (!matchRecordsHydrated) {
    const persisted = await listMatchRecords(200);
    for (const row of persisted) {
      if (!matchRecordCache.some((item) => item.id === row.id)) matchRecordCache.push(row);
    }
    matchRecordsHydrated = true;
  }
  matchRecordCache.unshift(snapshot);
  if (matchRecordCache.length > 200) matchRecordCache.length = 200;
  await saveMatchRecord(snapshot);
}

export type MatchHistoryEntry = {
  id: string;
  roomName: string;
  won: boolean;
  team: string;
  handsBlue: number;
  handsRed: number;
  playedAt: string;
  teammates: string[];
  opponents: string[];
};

/** OPT-2 / DB-005: history page size (unchanged client default) and the
 * server-side offset bound that keeps pagination from being a table dump. */
export const HISTORY_PAGE_SIZE = 20;
export const MAX_HISTORY_OFFSET = 1_000;

export async function matchHistoryFor(playerId: string): Promise<MatchHistoryEntry[]> {
  return (await matchHistoryPage(playerId, 0)).entries;
}

/** OPT-2 / DB-005: paginated per-player history. hasMore is computed over
 * the player's FULL filtered record list, so clients can page with
 * ?offset= until hasMore turns false. */
export async function matchHistoryPage(
  playerId: string,
  offset = 0,
): Promise<{ entries: MatchHistoryEntry[]; hasMore: boolean; offset: number }> {
  if (!matchRecordsHydrated) {
    const persisted = await listMatchRecords(200);
    for (const row of persisted) {
      if (!matchRecordCache.some((item) => item.id === row.id)) matchRecordCache.push(row);
    }
    matchRecordsHydrated = true;
  }
  const clamped = Math.max(0, Math.min(Math.trunc(offset) || 0, MAX_HISTORY_OFFSET));
  const mine = matchRecordCache.filter(
    (record) =>
      record.bluePlayerIds.includes(playerId) || record.redPlayerIds.includes(playerId),
  );
  const entries = mine
    .slice(clamped, clamped + HISTORY_PAGE_SIZE)
    .map((record) => {
      const onBlue = record.bluePlayerIds.includes(playerId);
      const namesById = new Map(record.playerNames.map((item) => [item.playerId, item.displayName]));
      const myTeamIds = onBlue ? record.bluePlayerIds : record.redPlayerIds;
      const otherTeamIds = onBlue ? record.redPlayerIds : record.bluePlayerIds;
      return {
        id: record.id,
        roomName: record.roomName,
        won: (onBlue && record.winner === "blue") || (!onBlue && record.winner === "red"),
        team: onBlue ? "blue" : "red",
        handsBlue: record.handsBlue,
        handsRed: record.handsRed,
        playedAt: record.playedAt,
        teammates: myTeamIds.filter((id) => id !== playerId).map((id) => namesById.get(id) ?? id),
        opponents: otherTeamIds.map((id) => namesById.get(id) ?? id),
      };
    });
  return { entries, hasMore: mine.length > clamped + HISTORY_PAGE_SIZE, offset: clamped };
}

export async function matchSummaryFor(playerId: string): Promise<{ wins: number; losses: number; handsWon: number; handsLost: number }> {
  const entries = await matchHistoryFor(playerId);
  return {
    wins: entries.filter((entry) => entry.won).length,
    losses: entries.filter((entry) => !entry.won).length,
    handsWon: entries.reduce((sum, entry) => sum + (entry.won ? (entry.team === "blue" ? entry.handsBlue : entry.handsRed) : entry.team === "blue" ? entry.handsBlue : entry.handsRed), 0),
    handsLost: entries.reduce((sum, entry) => sum + (entry.won ? (entry.team === "blue" ? entry.handsRed : entry.handsBlue) : entry.team === "blue" ? entry.handsRed : entry.handsBlue), 0),
  };
}

// ---------------------------------------------------------------------------
// Friends
// ---------------------------------------------------------------------------

const friendCache = new Map<string, Set<string>>();
const friendsHydrated = new Set<string>();

export async function friendIdsFor(playerId: string): Promise<string[]> {
  if (!friendsHydrated.has(playerId)) {
    const persisted = await listFriendIds(playerId);
    friendCache.set(playerId, new Set(persisted));
    friendsHydrated.add(playerId);
  }
  return [...(friendCache.get(playerId) ?? new Set<string>())];
}

export async function addFriendFor(playerId: string, friendId: string): Promise<void> {
  await friendIdsFor(playerId);
  const set = friendCache.get(playerId) ?? new Set<string>();
  set.add(friendId);
  friendCache.set(playerId, set);
  await saveFriend(playerId, friendId);
}

export async function removeFriendFor(playerId: string, friendId: string): Promise<void> {
  await friendIdsFor(playerId);
  friendCache.get(playerId)?.delete(friendId);
  await deleteFriend(playerId, friendId);
}
