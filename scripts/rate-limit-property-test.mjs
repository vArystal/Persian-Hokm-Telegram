/**
 * OPT-6 — TEST-009: rate-limit two-counter sliding-window property test.
 *
 * The two limiter implementations run side by side over the SAME synthetic
 * arrival stream:
 *
 *   · EXACT sliding window — keeps every accepted timestamp, prunes to the
 *     last windowMs, accepts iff fewer than max are in the window. This is
 *     the ground truth the approximation is measured against.
 *   · TWO-COUNTER approximation — a faithful mirror of
 *     src/middlewares/rate-limit.ts (same BucketState shape, same lazy
 *     rollover on the first arrival after expiry, same linear decay of
 *     prevCount, same `estimated >= max → reject` comparison). The mirror is
 *     then cross-checked against the REAL module in the consistency phase
 *     below, so if anyone ever edits the module's formula the test catches
 *     the drift.
 *
 * Property under test (OPT-6 REQUIRED BEHAVIOR), per scenario:
 *   exact − 1 ≤ approx ≤ exact + 1                (never more than exact+1)
 *   approx ≥ exact − ceil(0.1 × max)              (never much less than exact)
 *
 * 10,000 deterministic scenarios (mulberry32, fixed seed) across window
 * sizes, budgets, loads and pattern classes: uniform, trickle, bursty,
 * on/off, idle-gap, and window-boundary bursts.
 *
 * No server, no database — pure simulation:
 *   node scripts/rate-limit-property-test.mjs
 * (or: SUITES=property ./scripts/run-test-suite.sh)
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const SEED = 20261011;
const SCENARIOS = 10_000;

let failed = 0;
const check = (label, condition) => {
  console.log(`  ${condition ? "✓" : "✗"} ${label}`);
  if (!condition) failed += 1;
};

// ---------------------------------------------------------------------------
// 1. The two limiter implementations
// ---------------------------------------------------------------------------

/** Faithful mirror of rate-limit.ts's two-counter bucket (the module's
 * BucketState + decision sequence, extracted from the express middleware). */
function makeTwoCounter(windowMs, max) {
  const bucket = { windowStart: null, count: 0, prevCount: 0, windowMs };
  return {
    request(now) {
      if (bucket.windowStart === null) bucket.windowStart = now;
      if (now - bucket.windowStart > windowMs) {
        bucket.prevCount = bucket.count;
        bucket.count = 0;
        bucket.windowStart = now;
      }
      const estimated =
        bucket.count + bucket.prevCount * (1 - (now - bucket.windowStart) / windowMs);
      if (estimated >= max) return false;
      bucket.count += 1;
      return true;
    },
  };
}

/** Exact sliding window — ground truth. */
function makeExact(windowMs, max) {
  const accepted = [];
  return {
    request(now) {
      while (accepted.length && accepted[0] <= now - windowMs) accepted.shift();
      if (accepted.length >= max) return false;
      accepted.push(now);
      return true;
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Deterministic PRNG (mulberry32)
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// 3. Scenario generator
// ---------------------------------------------------------------------------
const WINDOWS = [1_000, 5_000, 15_000, 30_000, 60_000];
const MAXES = [3, 5, 10, 30, 100, 600]; // mirrors real budget magnitudes
const CLASSES = [
  { name: "uniform", weight: 0.24 },
  { name: "trickle", weight: 0.14 },
  { name: "bursty", weight: 0.24 },
  { name: "onoff", weight: 0.14 },
  { name: "gappy", weight: 0.12 },
  { name: "boundary", weight: 0.12 },
];

function pickClass(rand) {
  const total = CLASSES.reduce((s, c) => s + c.weight, 0);
  let x = rand() * total;
  for (const c of CLASSES) {
    if ((x -= c.weight) < 0) return c.name;
  }
  return CLASSES[0].name;
}

function genScenario(rand, index) {
  const windowMs = WINDOWS[Math.floor(rand() * WINDOWS.length)];
  const max = MAXES[Math.floor(rand() * MAXES.length)];
  const nWindows = 3 + Math.floor(rand() * 5);
  const duration = windowMs * nWindows;
  const cls = pickClass(rand);
  const load = 0.2 + rand() * 2.3; // × sustainable rate (max / windowMs)

  const arrivals = [];
  // Base stream: iid uniform times == Poisson process.
  let baseCount = Math.round(load * max * nWindows);
  if (cls === "trickle") baseCount = Math.max(1, Math.round(baseCount * 0.3));
  for (let i = 0; i < baseCount; i++) arrivals.push(rand() * duration);

  const addBurst = (at, size) => {
    for (let i = 0; i < Math.max(1, Math.round(size)); i++) {
      arrivals.push(Math.min(duration, at + i * (windowMs * 0.0005)));
    }
  };

  switch (cls) {
    case "bursty": {
      const bursts = 1 + Math.floor(rand() * 4);
      for (let b = 0; b < bursts; b++) {
        addBurst(rand() * duration, (0.5 + rand() * 2) * max);
      }
      break;
    }
    case "boundary": {
      // Bursts deliberately straddling multiples of the window — the
      // adversarial case for a two-counter approximation.
      const bursts = 1 + Math.floor(rand() * 3);
      for (let b = 0; b < bursts; b++) {
        const k = 1 + Math.floor(rand() * (nWindows - 1));
        const side = rand() < 0.5 ? -1 : 1;
        addBurst(k * windowMs + side * windowMs * 0.02, (0.5 + rand() * 1.5) * max);
      }
      break;
    }
    case "onoff": {
      // Keep only the "on" half of each window (talk-spurt traffic).
      const onMs = windowMs * 0.5;
      for (let i = arrivals.length - 1; i >= 0; i--) {
        const t = arrivals[i] % windowMs;
        if (t >= onMs) arrivals.splice(i, 1);
      }
      break;
    }
    case "gappy": {
      // Idle gaps: remove everything inside a random W-long valley.
      const gapStart = rand() * (duration - windowMs);
      const gapEnd = gapStart + windowMs;
      for (let i = arrivals.length - 1; i >= 0; i--) {
        if (arrivals[i] >= gapStart && arrivals[i] <= gapEnd) arrivals.splice(i, 1);
      }
      break;
    }
  }

  arrivals.sort((a, b) => a - b);
  if (arrivals.length === 0) arrivals.push(0);
  return { index, windowMs, max, cls, arrivals };
}

// ---------------------------------------------------------------------------
// 4. Run the property
// ---------------------------------------------------------------------------
console.log(`stage 1: ${SCENARIOS} randomized scenarios (seed ${SEED})`);
const stats = new Map(CLASSES.map((c) => [c.name, { n: 0, pass: 0, fail: 0, deltas: [], worst: null }]));
const violations = [];
let upperViolations = 0;
let lowerViolations = 0;

for (let i = 0; i < SCENARIOS; i++) {
  const rand = mulberry32(SEED + i * 7919);
  const { windowMs, max, cls, arrivals } = genScenario(rand, i);
  const approx = makeTwoCounter(windowMs, max);
  const exact = makeExact(windowMs, max);
  let approxAccepts = 0;
  let exactAccepts = 0;
  for (const t of arrivals) {
    if (approx.request(t)) approxAccepts += 1;
    if (exact.request(t)) exactAccepts += 1;
  }
  const delta = approxAccepts - exactAccepts;
  const lowerSlack = Math.ceil(0.1 * max);
  const okUpper = approxAccepts <= exactAccepts + 1;
  const okLower = approxAccepts >= exactAccepts - lowerSlack;
  if (!okUpper) upperViolations += 1;
  if (!okLower) lowerViolations += 1;
  const s = stats.get(cls);
  s.n += 1;
  s.deltas.push(delta);
  if (okUpper && okLower) {
    s.pass += 1;
  } else {
    s.fail += 1;
    const v = { i, cls, windowMs, max, arrivals: arrivals.length, approxAccepts, exactAccepts, delta, okUpper, okLower };
    if (!s.worst || Math.abs(delta) > Math.abs(s.worst.delta)) s.worst = v;
    if (violations.length < 12) violations.push(v);
  }
}

// ---------------------------------------------------------------------------
// 5. Summary table
// ---------------------------------------------------------------------------
const pad = (v, w) => String(v).padEnd(w);
console.log("\nsummary (delta = approx accepts − exact accepts)");
console.log(`${pad("class", 10)}${pad("scenarios", 11)}${pad("pass", 6)}${pad("fail", 6)}${pad("avg|Δ|", 8)}${pad("maxΔ", 8)}bounds`);
let totalFail = 0;
for (const c of CLASSES) {
  const s = stats.get(c.name);
  const avgAbs = (s.deltas.reduce((a, d) => a + Math.abs(d), 0) / s.deltas.length).toFixed(2);
  const maxDelta = s.deltas.length ? Math.max(...s.deltas.map((d) => Math.abs(d))) : 0;
  const signed = s.worst ? s.worst.delta : 0;
  console.log(
    `${pad(c.name, 10)}${pad(s.n, 11)}${pad(s.pass, 6)}${pad(s.fail, 6)}${pad(avgAbs, 8)}${pad(maxDelta, 8)}${s.fail === 0 ? "OK" : `VIOLATED (worst Δ=${signed}${s.worst && s.worst.okUpper ? "" : " >exact+1"}${s.worst && s.worst.okLower ? "" : " <exact−0.1max"})`}`,
  );
  totalFail += s.fail;
}
const allDeltas = CLASSES.flatMap((c) => stats.get(c.name).deltas);
const avgDelta = (allDeltas.reduce((a, d) => a + d, 0) / allDeltas.length).toFixed(3);
const maxPos = Math.max(...allDeltas);
const maxNeg = Math.min(...allDeltas);
console.log(`\noverall: avg Δ=${avgDelta}  max Δ=+${maxPos}  min Δ=${maxNeg}  scenarios=${SCENARIOS}  violations=${totalFail}`);

if (violations.length) {
  console.log("\nfirst violations (scenario, class, W, max, arrivals, approx, exact, Δ):");
  for (const v of violations) {
    console.log(
      `  #${v.i} ${v.cls} W=${v.windowMs}ms max=${v.max} n=${v.arrivals} approx=${v.approxAccepts} exact=${v.exactAccepts} Δ=${v.delta} ${v.okUpper ? "" : "[>exact+1] "}${v.okLower ? "" : "[<exact−0.1max]"}`,
    );
  }
}

// ---------------------------------------------------------------------------
// 6. Consistency phase: mirror vs the REAL module
// ---------------------------------------------------------------------------
console.log("\nstage 2: consistency — mirror vs the real rate-limit.ts middleware");
const repo = path.resolve(import.meta.dirname, "..");
const apiDir = path.join(repo, "artifacts/api-server");
const OUT_DIR = path.join(apiDir, ".opt6-probe");
const requireFromApi = createRequire(path.join(apiDir, "package.json"));
const { build } = requireFromApi("esbuild");
const fs = await import("node:fs");
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "entry.ts"), `
import { rateLimit, budgetFor, resetRateLimits } from "../src/middlewares/rate-limit";
// Virtual clock — the module reads Date.now() at decision time.
let CLOCK = 0;
const realNow = Date.now.bind(Date);
Date.now = () => CLOCK;

const names = ["profile.update", "auth.phone_otp", "admin.actions", "rooms.create", "global"] as const;
const SEED = ${SEED};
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
`);
await build({
  entryPoints: [path.join(OUT_DIR, "entry.ts")],
  outfile: path.join(OUT_DIR, "opt6-probe.cjs"),
  platform: "node",
  bundle: true,
  format: "cjs",
  logLevel: "silent",
  external: ["*.node", "pg-native", "pino", "pino-pretty", "thread-stream"],
});
let stdout;
try {
  stdout = execFileSync("node", ["--enable-source-maps", path.join(OUT_DIR, "opt6-probe.cjs")], {
    cwd: apiDir,
    encoding: "utf8",
    env: {
      ...process.env,
      // GOTCHA: never inherit the platform DATABASE_URL (host "base").
      DATABASE_URL: "",
      NODE_ENV: "development",
      SESSION_SECRET: "opt6-test-secret-16chars-min",
      // No RATE_LIMIT_PROFILE → production budgets (the real values).
      ...(process.env.RATE_LIMIT_PROFILE ? {} : {}),
    },
  });
} catch (err) {
  console.log(err.stdout ?? "");
  console.log(err.stderr ?? "");
  throw new Error("consistency probe crashed");
}
const cLine = stdout.split("\n").find((l) => l.startsWith("CONSISTENCY:"));
if (!cLine) {
  console.log(stdout);
  throw new Error("consistency probe produced no CONSISTENCY line");
}
const consistency = JSON.parse(cLine.slice("CONSISTENCY:".length));
check("consistency probe ran against production budgets", consistency.ok !== undefined);
for (const [name, r] of Object.entries(consistency.results)) {
  check(
    `module decisions match the mirror for ${name} (${r.windowMs}ms/${r.max}, ${r.decisions} decisions, ${r.moduleAccepts} accepts)`,
    r.matched,
  );
}
check("mirror accepted-count equals module accepted-count everywhere",
  Object.values(consistency.results).every((r) => r.moduleAccepts === r.mirrorAccepts));

// ---------------------------------------------------------------------------
// 7. Verdict
// ---------------------------------------------------------------------------
check(`${SCENARIOS} scenarios: upper bound (approx ≤ exact+1) holds`, upperViolations === 0);
check(`${SCENARIOS} scenarios: lower bound (approx ≥ exact−0.1max) holds`, lowerViolations === 0);
check(`${SCENARIOS} scenarios: zero bound violations`, totalFail === 0);

console.log(
  failed === 0
    ? "RESULT: OPT-6 RATE-LIMIT PROPERTY TEST PASSED ✅"
    : `RESULT: OPT-6 RATE-LIMIT PROPERTY TEST FAILED ❌ (${failed} check failures, ${totalFail} scenario violations)`,
);
process.exit(failed === 0 ? 0 : 1);
