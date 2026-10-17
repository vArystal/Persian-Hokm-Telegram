
import { rateLimit, budgetFor, resetRateLimits } from "../src/middlewares/rate-limit";
// Virtual clock — the module reads Date.now() at decision time.
let CLOCK = 0;
const realNow = Date.now.bind(Date);
Date.now = () => CLOCK;

const names = ["profile.update", "auth.phone_otp", "admin.actions", "rooms.create", "global"] as const;
const SEED = 20261011;
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Mirror of the module's two-counter decision sequence (must stay in sync
// with scripts/rate-limit-property-test.mjs).
function makeTwoCounter(windowMs: number, max: number) {
  const bucket: { windowStart: number | null; count: number; prevCount: number } = { windowStart: null, count: 0, prevCount: 0 };
  return (now: number) => {
    if (bucket.windowStart === null) bucket.windowStart = now;
    if (now - bucket.windowStart > windowMs) { bucket.prevCount = bucket.count; bucket.count = 0; bucket.windowStart = now; }
    const estimated = bucket.count + bucket.prevCount * (1 - (now - bucket.windowStart) / windowMs);
    if (estimated >= max) return false;
    bucket.count += 1;
    return true;
  };
}

const results: Record<string, { matched: boolean; moduleAccepts: number; mirrorAccepts: number; windowMs: number; max: number; decisions: number }> = {};
let ok = true;
for (const name of names) {
  resetRateLimits();
  const { windowMs, max } = budgetFor(name);
  const mw = rateLimit({ name });
  const mirror = makeTwoCounter(windowMs, max);
  let moduleAccepts = 0;
  let mirrorAccepts = 0;
  let mismatches = 0;
  const rand = mulberry32(SEED + windowMs + max);
  // 6 windows of mixed traffic: uniform base + a few bursts + an idle gap.
  const duration = windowMs * 6;
  const arrivals: number[] = [];
  for (let i = 0; i < Math.round(max * 6 * 0.8); i++) arrivals.push(rand() * duration);
  for (let b = 0; b < 3; b++) {
    const at = rand() * duration;
    for (let i = 0; i < Math.round(max * (0.5 + rand() * 1.5)); i++) arrivals.push(Math.min(duration, at + i * windowMs * 0.0005));
  }
  arrivals.sort((a, b) => a - b);
  for (const t of arrivals) {
    CLOCK = Math.round(t);
    let accepted = false;
    const res = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      status(c: number) { res.statusCode = c; return res; },
      set(k: string, v: string) { res.headers[k] = v; return res; },
      json(b: unknown) { (res as any).body = b; return res; },
    };
    mw({ player: { id: "prop" } } as any, res as any, () => { accepted = true; });
    const want = mirror(CLOCK); // same rounded clock the module sees
    if (accepted !== want) mismatches += 1;
    if (accepted) moduleAccepts += 1;
    if (want) mirrorAccepts += 1;
  }
  results[name] = { matched: mismatches === 0, moduleAccepts, mirrorAccepts, windowMs, max, decisions: arrivals.length };
  if (mismatches !== 0) ok = false;
  void realNow;
}
console.log("CONSISTENCY:" + JSON.stringify({ ok, results }));
process.exit(0);
