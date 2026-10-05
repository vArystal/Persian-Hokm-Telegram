import { env } from "../lib/env";
import type { AuthedRequest } from "./auth";
import type { Response, NextFunction } from "express";

/**
 * Sliding-window rate limiter. Returns an express middleware. When the
 * bucket overflows, the request is rejected with 429 + Retry-After.
 *
 * Each rateLimit() invocation is a DIFFERENT budget (global, room-create,
 * tournament join, …) — its bucket entries are namespaced so one limiter's
 * window never counts toward another's.
 */

export type LimitName =
  | "global"
  | "sse.connect"
  | "admin.actions"
  | "account.telegram_link"
  | "account.phone_otp"
  | "account.phone_verify"
  | "auth.phone_otp"
  | "auth.phone_verify"
  | "rooms.create"
  | "rooms.join"
  | "rooms.join_by_code"
  | "rooms.lookup"
  | "shop.purchase"
  | "purchase.request"
  | "quickMatch.join"
  | "quickMatch.playBots"
  | "tournament.join"
  | "reports.create"
  | "profile.equip"
  | "profile.update"
  | "partners.invite"
  | "pass.claim"
  | "pass.purchase"
  | "profile.export"
  | "profile.delete";

export type RateLimitProfile = "production" | "test";

/** Production budgets: realistic limits a real player should never hit. */
const PRODUCTION_BUDGETS: Record<LimitName, { windowMs: number; max: number }> = {
  global: { windowMs: 60_000, max: 600 },
  // REM-008 (SEC-003): admin operations (bans, grants, room closure,
  // audit reads) get defense in depth — a compromised admin token or a
  // runaway client cannot hammer them faster than 30/min.
  "admin.actions": { windowMs: 60_000, max: 30 },
  // REM-006 (API-005/REL-003): SSE connects get their own budget so a
  // browser-tab-restore reconnect storm can never burn the player's global
  // request budget. 20 fresh streams/min is far above legitimate traffic
  // (one tab = one long-lived connection + occasional reconnects).
  "sse.connect": { windowMs: 60_000, max: 20 },
  "rooms.create": { windowMs: 60_000, max: 10 },
  "rooms.join": { windowMs: 60_000, max: 60 },
  "rooms.join_by_code": { windowMs: 60_000, max: 10 },
  "rooms.lookup": { windowMs: 60_000, max: 60 },
  "shop.purchase": { windowMs: 60_000, max: 20 },
  "purchase.request": { windowMs: 60_000, max: 5 },
  "quickMatch.join": { windowMs: 60_000, max: 15 },
  "quickMatch.playBots": { windowMs: 60_000, max: 10 },
  "tournament.join": { windowMs: 60_000, max: 5 },
  "reports.create": { windowMs: 60_000, max: 10 },
  "profile.equip": { windowMs: 60_000, max: 30 },
  "profile.update": { windowMs: 60_000, max: 30 },
  "partners.invite": { windowMs: 60_000, max: 10 },
  "pass.claim": { windowMs: 60_000, max: 20 },
  "pass.purchase": { windowMs: 60_000, max: 10 },
  "profile.export": { windowMs: 60_000, max: 10 },
  "profile.delete": { windowMs: 60_000, max: 3 },
  "account.telegram_link": { windowMs: 60_000, max: 5 },
  "account.phone_otp": { windowMs: 60_000, max: 3 },
  "account.phone_verify": { windowMs: 60_000, max: 10 },
  "auth.phone_otp": { windowMs: 60_000, max: 3 },
  "auth.phone_verify": { windowMs: 60_000, max: 10 },
};

/**
 * Test budgets (RATE_LIMIT_PROFILE=test): the harness's happy-path traffic
 * (full hands, shop, tournaments, quick-match) is far denser than a real
 * player's, so those budgets are relaxed. `reports.create` intentionally
 * stays at the production value — the moderation suite deliberately trips
 * it to prove the limiter fires.
 */
const TEST_BUDGETS: Record<LimitName, { windowMs: number; max: number }> = {
  global: { windowMs: 60_000, max: 6000 },
  // REM-008: smoke's admin suite makes more than 30 calls/min.
  "admin.actions": { windowMs: 60_000, max: 300 },
  // REM-006: generous harness headroom; smoke lowers it further via
  // RATE_LIMIT_SSE_CONNECT_MAX=20 to prove the 21st burst connect 429s.
  "sse.connect": { windowMs: 60_000, max: 200 },
  "rooms.create": { windowMs: 60_000, max: 200 },
  "rooms.join": { windowMs: 60_000, max: 1000 },
  "rooms.join_by_code": { windowMs: 60_000, max: 400 },
  "rooms.lookup": { windowMs: 60_000, max: 1000 },
  "shop.purchase": { windowMs: 60_000, max: 400 },
  "purchase.request": { windowMs: 60_000, max: 50 },
  "quickMatch.join": { windowMs: 60_000, max: 300 },
  "quickMatch.playBots": { windowMs: 60_000, max: 300 },
  "tournament.join": { windowMs: 60_000, max: 100 },
  "reports.create": { windowMs: 60_000, max: 10 },
  "profile.equip": { windowMs: 60_000, max: 400 },
  "profile.update": { windowMs: 60_000, max: 400 },
  "partners.invite": { windowMs: 60_000, max: 400 },
  "pass.claim": { windowMs: 60_000, max: 400 },
  "pass.purchase": { windowMs: 60_000, max: 400 },
  "profile.export": { windowMs: 60_000, max: 400 },
  "profile.delete": { windowMs: 60_000, max: 400 },
  "account.telegram_link": { windowMs: 60_000, max: 5 },
  "account.phone_otp": { windowMs: 60_000, max: 3 },
  "account.phone_verify": { windowMs: 60_000, max: 10 },
  "auth.phone_otp": { windowMs: 60_000, max: 3 },
  "auth.phone_verify": { windowMs: 60_000, max: 10 },
};

/** The active profile (production unless RATE_LIMIT_PROFILE=test). */
export function activeRateLimitProfile(): RateLimitProfile {
  return env.rateLimitProfile;
}

/** Profile-aware budget for a named limiter. */
export function budgetFor(name: LimitName): { windowMs: number; max: number } {
  const table = activeRateLimitProfile() === "test" ? TEST_BUDGETS : PRODUCTION_BUDGETS;
  const budget = { ...table[name] };
  if (name === "global") {
    if (env.rateLimitGlobalMax > 0) budget.max = env.rateLimitGlobalMax;
  }
  if (name === "sse.connect") {
    if (env.rateLimitSseConnectMax > 0) budget.max = env.rateLimitSseConnectMax;
  }
  return budget;
}

type RateLimitOptions = {
  /** which named budget this limiter enforces */
  name: LimitName;
  /** extract the bucket key from the request (defaults to player id) */
  key?: (req: AuthedRequest) => string;
  /** Persian rejection message */
  message?: string;
};

/**
 * Two-counter sliding-window approximation (the standard Cloudflare scheme):
 * each bucket keeps { windowStart, count, prevCount } and estimates the true
 * sliding-window count as
 *   count + prevCount * (1 - (now - windowStart) / windowMs)
 * O(1) memory and time per request, ~95% accurate against the exact window.
 */
type BucketState = { windowStart: number; count: number; prevCount: number; windowMs: number };

const buckets = new Map<string, BucketState>();
let limiterSeq = 0;

// Periodic sweep: delete buckets whose newest activity is older than twice
// their window, so per-player keys never accumulate unboundedly. .unref() so
// the interval never keeps the process alive on its own.
const bucketSweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (now - bucket.windowStart > bucket.windowMs * 2) buckets.delete(key);
  }
}, 60_000);
bucketSweeper.unref();

export function rateLimit(options: RateLimitOptions) {
  const { name, key, message = "درخواست‌های شما زیاد سریع است؛ کمی صبر کنید." } = options;
  const { windowMs, max } = budgetFor(name);
  const namespace = `L${++limiterSeq}`;
  const keyOf = key ?? ((req: AuthedRequest) => req.player?.id ?? "anon");

  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const key = `${namespace}:${name}:${keyOf(req)}`;
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { windowStart: now, count: 0, prevCount: 0, windowMs };
      buckets.set(key, bucket);
    }
    if (now - bucket.windowStart > windowMs) {
      // The previous window closed: its count decays into the new one.
      bucket.prevCount = bucket.count;
      bucket.count = 0;
      bucket.windowStart = now;
    }
    const estimated = bucket.count + bucket.prevCount * (1 - (now - bucket.windowStart) / windowMs);
    if (estimated >= max) {
      res.status(429).set("Retry-After", String(Math.ceil(windowMs / 1000))).json({ error: message });
      return;
    }
    bucket.count += 1;
    next();
  };
}

/** Test hook: clear all buckets. */
export function resetRateLimits() {
  buckets.clear();
}
