/**
 * Finding #9 unit probe: setBounded caps Map growth and evicts oldest-first.
 * Bundles src/lib/bounded-map.ts with esbuild, then checks cap enforcement,
 * insertion-order eviction and value overwrite semantics.
 * Run: node scripts/test-bounded-map.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const repo = path.resolve(import.meta.dirname, "..");
const outDir = mkdtempSync(path.join(tmpdir(), "bounded-map-"));
const bundle = path.join(outDir, "bounded-map.cjs");

try {
  execFileSync(
    path.join(repo, "artifacts/api-server/node_modules/.bin/esbuild"),
    [
      path.join(repo, "artifacts/api-server/src/lib/bounded-map.ts"),
      "--bundle", "--platform=node", "--format=cjs",
      `--outfile=${bundle}`,
    ],
    { stdio: "pipe" },
  );
  const { setBounded } = createRequire(import.meta.url)(bundle);

  let failures = 0;
  const ok = (label) => console.log(`  ✓ ${label}`);
  const fail = (label, detail) => { failures += 1; console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`); };

  // 1. grows freely below the cap
  const m = new Map();
  for (let i = 0; i < 500; i += 1) setBounded(m, i, `v${i}`);
  if (m.size === 500) ok("map grows to the cap (500) without eviction");
  else fail("wrong size below cap", String(m.size));

  // 2. inserting past the cap evicts the OLDEST entry, exactly one per insert
  setBounded(m, 500, "v500");
  if (m.size === 500 && !m.has(0) && m.has(1) && m.has(500)) ok("501st insert evicts exactly the oldest (0), keeps the newest");
  else fail("cap eviction wrong", `size=${m.size} has0=${m.has(0)} has1=${m.has(1)} has500=${m.has(500)}`);

  // 3. after many inserts, only the newest 500 keys remain, in order
  for (let i = 501; i < 1200; i += 1) setBounded(m, i, `v${i}`);
  const keys = [...m.keys()];
  const contiguous = keys.length === 500 && keys.every((k, idx) => k === 700 + idx);
  if (contiguous) ok("700 inserts total leave exactly the newest 500 keys (700..1199)");
  else fail("sliding window wrong", `first=${keys[0]} last=${keys[keys.length - 1]} n=${keys.length}`);

  // 4. overwriting an existing key must not count as growth
  const m2 = new Map();
  for (let i = 0; i < 10; i += 1) setBounded(m2, i, `v${i}`, 10);
  for (let r = 0; r < 5; r += 1) for (let i = 0; i < 10; i += 1) setBounded(m2, i, `round${r}`, 10);
  if (m2.size === 10 && [...m2.values()].every((v) => v === "round4")) ok("overwrites update in place and never evict");
  else fail("overwrite semantics wrong", `size=${m2.size}`);

  // 5. custom cap honored (small maps for threading use)
  const m3 = new Map();
  for (let i = 0; i < 8; i += 1) setBounded(m3, i, i, 3);
  if (m3.size === 3 && [...m3.keys()].join(",") === "5,6,7") ok("custom cap (3) keeps only the newest keys");
  else fail("custom cap wrong", [...m3.keys()].join(","));

  console.log(failures === 0 ? "bounded-map: ALL PASSED ✅" : `bounded-map: ${failures} FAILED ❌`);
  process.exit(failures === 0 ? 0 : 1);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
