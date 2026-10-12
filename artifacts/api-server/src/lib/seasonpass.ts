/**
 * Phase 24 — VIP subscription + Season Pass.
 *
 * VIP is a rolling subscription (default 30 days) tracked on the profile
 * (`vipUntil`). Current entitlements:
 *   - 2x daily lucky-wheel rewards
 *   - visibility + purchase access to VIP-only shop items
 *
 * The Season Pass is per-ISO-week-season (same season as the weekly
 * tournament): a free track every player earns and a premium track unlocked
 * with Telegram Stars (or granted by an admin as a gift). Both tracks share
 * the same points ladder; points come from playing: +10 per hand, +100 per
 * match win, +30 per match loss.
 */
import {
  deletePassPremium,
  findPassPremium,
  findPassProgress,
  listPassClaims,
  savePassClaim,
  savePassPremium,
  savePassProgress,
} from "./persistence";
import { currentSeason, type Season } from "./economy";
import type { Player } from "../auth/players";

// ---------------------------------------------------------------------------
// VIP
// ---------------------------------------------------------------------------

/** Telegram Stars price of one VIP month (matches the Stars invoice). */
export const VIP_STARS_PRICE = 99;
export const VIP_DURATION_DAYS = 30;

export function isVipActive(player: { vipUntil?: string | null }): boolean {
  if (!player.vipUntil) return false;
  return new Date(player.vipUntil).getTime() > Date.now();
}

/** Wheel/shop multiplier for VIP players (2) vs everyone else (1). */
export function vipMultiplierFor(player: { vipUntil?: string | null }): number {
  return isVipActive(player) ? 2 : 1;
}

/** Extend (or start) a player's VIP subscription by `days` days from now. */
export async function grantVip(player: Player, days: number): Promise<string> {
  const base = Math.max(Date.now(), new Date(player.vipUntil ?? 0).getTime() || 0);
  const vipUntil = new Date(base + days * 86_400_000).toISOString();
  player.vipUntil = vipUntil;
  return vipUntil;
}

// ---------------------------------------------------------------------------
// Season Pass definition
// ---------------------------------------------------------------------------

/** Stars price of the premium track unlock for the current season. */
export const PASS_PREMIUM_STARS_PRICE = 149;

export const PASS_POINTS_PER_HAND = 10;
export const PASS_POINTS_PER_WIN = 100;
export const PASS_POINTS_PER_LOSS = 30;

export type PassReward = { coins?: number; gems?: number };

export type PassTierDef = {
  tier: number;
  threshold: number;
  free: PassReward;
  premium: PassReward;
};

/** 18 tiers — thresholds in season points; every tier pays both tracks. */
export const SEASON_PASS_TIERS: PassTierDef[] = [
  { tier: 1, threshold: 25, free: { coins: 150 }, premium: { coins: 300, gems: 1 } },
  { tier: 2, threshold: 75, free: { coins: 200 }, premium: { coins: 400, gems: 1 } },
  { tier: 3, threshold: 150, free: { coins: 250 }, premium: { coins: 500, gems: 2 } },
  { tier: 4, threshold: 250, free: { gems: 1 }, premium: { coins: 700, gems: 2 } },
  { tier: 5, threshold: 375, free: { coins: 350 }, premium: { coins: 900, gems: 3 } },
  { tier: 6, threshold: 500, free: { coins: 400 }, premium: { coins: 1100, gems: 3 } },
  { tier: 7, threshold: 650, free: { gems: 2 }, premium: { coins: 1300, gems: 4 } },
  { tier: 8, threshold: 800, free: { coins: 500 }, premium: { coins: 1600, gems: 4 } },
  { tier: 9, threshold: 1000, free: { coins: 600 }, premium: { coins: 1900, gems: 5 } },
  { tier: 10, threshold: 1200, free: { gems: 3 }, premium: { coins: 2200, gems: 5 } },
  { tier: 11, threshold: 1450, free: { coins: 800 }, premium: { coins: 2600, gems: 6 } },
  { tier: 12, threshold: 1700, free: { coins: 900 }, premium: { coins: 3000, gems: 6 } },
  { tier: 13, threshold: 2000, free: { gems: 4 }, premium: { coins: 3500, gems: 7 } },
  { tier: 14, threshold: 2300, free: { coins: 1100 }, premium: { coins: 4000, gems: 8 } },
  { tier: 15, threshold: 2600, free: { coins: 1300 }, premium: { coins: 4500, gems: 8 } },
  { tier: 16, threshold: 3000, free: { gems: 5 }, premium: { coins: 5200, gems: 10 } },
  { tier: 17, threshold: 3400, free: { coins: 1600 }, premium: { coins: 6000, gems: 12 } },
  { tier: 18, threshold: 4000, free: { coins: 2000, gems: 5 }, premium: { coins: 8000, gems: 15 } },
];

// ---------------------------------------------------------------------------
// Points & caches (mirrors the wheel/referral hydration pattern)
// ---------------------------------------------------------------------------

const progressCache = new Map<string, number>();
const progressHydrated = new Set<string>();
const claimCache = new Set<string>(); // playerId|seasonId|tier|track
const claimHydrated = new Set<string>();
const premiumCache = new Set<string>(); // playerId|seasonId
const premiumHydrated = new Set<string>();

const key = (playerId: string, seasonId: string) => `${playerId}|${seasonId}`;

/** Award season-pass points for the current season (hand played, match won…). */
export async function awardPassPoints(player: Player, points: number): Promise<number> {
  const season = currentSeason();
  const cacheKey = key(player.id, season.id);
  if (!progressHydrated.has(cacheKey)) {
    const persisted = await findPassProgress(player.id, season.id);
    progressCache.set(cacheKey, persisted?.points ?? 0);
    progressHydrated.add(cacheKey);
  }
  const total = Math.max(0, (progressCache.get(cacheKey) ?? 0) + points);
  progressCache.set(cacheKey, total);
  await savePassProgress({ playerId: player.id, seasonId: season.id, points: total });
  return total;
}

/** Unlock the premium track for a season (idempotent). */
export async function unlockPassPremium(player: Player, seasonId?: string): Promise<Season> {
  const season = currentSeason();
  const targetSeasonId = seasonId ?? season.id;
  await savePassPremium({
    playerId: player.id,
    seasonId: targetSeasonId,
    unlockedAt: new Date().toISOString(),
  });
  premiumCache.add(key(player.id, targetSeasonId));
  return season;
}

/** Refund support (2026-10-12): revoke a premium unlock (DB row + warm cache). */
export async function revokePassPremium(playerId: string, seasonId: string): Promise<void> {
  await deletePassPremium(playerId, seasonId);
  const cacheKey = key(playerId, seasonId);
  premiumCache.delete(cacheKey);
  premiumHydrated.delete(cacheKey); // re-resolve from persistence on the next check
}

export async function hasPassPremium(playerId: string, seasonId: string): Promise<boolean> {
  const cacheKey = key(playerId, seasonId);
  if (!premiumHydrated.has(cacheKey)) {
    const persisted = await findPassPremium(playerId, seasonId);
    if (persisted) premiumCache.add(cacheKey);
    premiumHydrated.add(cacheKey);
  }
  return premiumCache.has(cacheKey);
}

// ---------------------------------------------------------------------------
// Views & claims
// ---------------------------------------------------------------------------

export type PassTierView = {
  tier: number;
  threshold: number;
  free: PassReward;
  premium: PassReward;
  freeClaimed: boolean;
  premiumClaimed: boolean;
};

export type PassView = {
  seasonId: string;
  seasonTitle: string;
  endsAt: string;
  points: number;
  nextTierThreshold: number | null;
  tiers: PassTierView[];
  premiumUnlocked: boolean;
  premiumStarsPrice: number;
  vipActive: boolean;
  vipUntil: string | null;
  vipStarsPrice: number;
};

export async function passStateFor(player: Player): Promise<PassView> {
  const season = currentSeason();
  const cacheKey = key(player.id, season.id);
  if (!progressHydrated.has(cacheKey)) {
    const persisted = await findPassProgress(player.id, season.id);
    progressCache.set(cacheKey, persisted?.points ?? 0);
    progressHydrated.add(cacheKey);
  }
  const points = progressCache.get(cacheKey) ?? 0;

  if (!claimHydrated.has(cacheKey)) {
    const persisted = await listPassClaims(player.id, season.id);
    for (const claim of persisted) claimCache.add(`${cacheKey}|${claim.tier}|${claim.track}`);
    claimHydrated.add(cacheKey);
  }

  const premiumUnlocked = await hasPassPremium(player.id, season.id);
  const nextUnreached = SEASON_PASS_TIERS.find((tier) => tier.threshold > points);

  return {
    seasonId: season.id,
    seasonTitle: season.title,
    endsAt: season.endsAt,
    points,
    nextTierThreshold: nextUnreached?.threshold ?? null,
    tiers: SEASON_PASS_TIERS.map((tier) => ({
      tier: tier.tier,
      threshold: tier.threshold,
      free: tier.free,
      premium: tier.premium,
      freeClaimed: claimCache.has(`${cacheKey}|${tier.tier}|free`),
      premiumClaimed: claimCache.has(`${cacheKey}|${tier.tier}|premium`),
    })),
    premiumUnlocked,
    premiumStarsPrice: PASS_PREMIUM_STARS_PRICE,
    vipActive: isVipActive(player),
    vipUntil: player.vipUntil ?? null,
    vipStarsPrice: VIP_STARS_PRICE,
  };
}

export type ClaimedTier = {
  tier: number;
  track: "free" | "premium";
  points: number;
  reward: PassReward;
};

/**
 * Claim one tier reward on one track. Throws Error (Persian, user-facing) on:
 * unknown tier, insufficient points, premium track without premium unlock,
 * or a duplicate claim.
 */
export async function claimPassTier(
  player: Player,
  tier: number,
  track: "free" | "premium",
): Promise<ClaimedTier> {
  const season = currentSeason();
  const cacheKey = key(player.id, season.id);
  const def = SEASON_PASS_TIERS.find((candidate) => candidate.tier === tier);
  if (!def) throw new Error("چنین پله‌ای در گذرنامه‌ی فصل نیست.");

  if (!progressHydrated.has(cacheKey)) {
    const persisted = await findPassProgress(player.id, season.id);
    progressCache.set(cacheKey, persisted?.points ?? 0);
    progressHydrated.add(cacheKey);
  }
  // Permission gate first (403), then points/duplicate checks (400).
  if (track === "premium" && !(await hasPassPremium(player.id, season.id))) {
    throw new Error("مسیر ویژه فقط برای دارندگان گذرنامه‌ی ویژه باز است.");
  }

  const points = progressCache.get(cacheKey) ?? 0;
  if (points < def.threshold) throw new Error("برای این پله هنوز امتیاز کافی نداری.");

  const claimKey = `${cacheKey}|${tier}|${track}`;
  if (claimCache.has(claimKey)) throw new Error("پاداش این پله را قبلاً گرفته‌ای.");

  const reward = track === "free" ? def.free : def.premium;
  if (reward.coins) player.coins += reward.coins;
  if (reward.gems) player.gems += reward.gems;
  claimCache.add(claimKey);
  await savePassClaim({
    id: `claim-${cacheKey}-${tier}-${track}`,
    playerId: player.id,
    seasonId: season.id,
    tier,
    track,
    claimedAt: new Date().toISOString(),
  });
  return { tier, track, points, reward };
}
