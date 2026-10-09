#!/usr/bin/env node
/**
 * OPT-1 route-registry guard (ARCH-002/ARCH-004/QUAL-001).
 *
 * Dumps the FULL mounted-route registry of the api-server router (method,
 * path, and the auth/rate-limit middleware stack in mount order) and asserts
 * it against a captured baseline. Purpose: route-extraction refactors must
 * move code WITHOUT changing the mounted surface — no route lost, no
 * middleware dropped, no limiter silently removed (SEC requirement).
 *
 * Usage:
 *   node scripts/route-registry-test.mjs --capture   # write/refresh baseline
 *   node scripts/route-registry-test.mjs             # compare against baseline
 *
 * How it works:
 *  1. esbuild-bundles a tiny entry (src/routes/hokm.ts default export) into
 *     artifacts/api-server/.route-registry/route-registry.cjs — same bundler
 *     and platform as the production build, so middleware function names and
 *     closure sources reflect the shipped layout.
 *  2. Runs the bundle with NODE_ENV=production (plain pino, no transport
 *     worker) — importing the router module mounts every route; no server
 *     listens, no DB is touched, no timers start.
 *  3. Walks express Router#stack: for each route, records [METHOD, path,
 *     "mw1|mw2|..."] where the final handler layer is recorded as
 *     "<handler>" (its anonymous arrow source is NOT stable across module
 *     moves — that is exactly the refactor — so only the guard middleware
 *     stack is hashed) and every guard middleware is recorded as its
 *     function name (requireAuth, requireAdmin) or, for anonymous closures
 *     (rateLimit buckets, sseConnectLimiter), a djb2 hash of its source.
 *     All rateLimit closures share one hash by construction — the registry
 *     asserts their PRESENCE and STACK POSITION per route, which is the
 *     "no route loses its limiter" invariant.
 *  4. Sorts rows and compares to scripts/route-registry.baseline.json.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const apiDir = path.join(repoRoot, "artifacts", "api-server");
const outDir = path.join(apiDir, ".route-registry");
const baselinePath = path.join(scriptDir, "route-registry.baseline.json");

// esbuild lives in api-server's node_modules (not at repo root).
const requireFromApi = createRequire(path.join(apiDir, "package.json"));
const { build } = requireFromApi("esbuild");

const ENTRY = `import router from "../src/routes/hokm";

function describeHandle(handle: any): string {
  const name = typeof handle?.name === "string" && handle.name ? handle.name : "";
  if (name) return name;
  const src = String(handle);
  let h = 5381;
  for (let i = 0; i < src.length; i += 1) h = ((h << 5) + h + src.charCodeAt(i)) | 0;
  return "anon:" + (h >>> 0).toString(16);
}

const rows: Array<Array<string>> = [];
for (const layer of (router as any).stack) {
  const route = layer.route;
  if (!route) continue;
  const stack = route.stack.map((l: any, i: number, all: any[]) =>
    i === all.length - 1 ? "<handler>" : describeHandle(l.handle));
  for (const method of Object.keys(route.methods)) {
    if (!route.methods[method]) continue;
    rows.push([method.toUpperCase(), route.path, stack.join("|")]);
  }
}
rows.sort((a: any, b: any) => (a[1] + " " + a[0]).localeCompare(b[1] + " " + b[0]));
console.log("REGISTRY:" + JSON.stringify(rows));
`;

async function dumpRegistry() {
  mkdirSync(outDir, { recursive: true });
  const entryPath = path.join(outDir, "entry.ts");
  writeFileSync(entryPath, ENTRY);
  await build({
    entryPoints: [entryPath],
    outfile: path.join(outDir, "route-registry.cjs"),
    platform: "node",
    bundle: true,
    format: "cjs",
    logLevel: "silent",
    external: ["*.node", "pg-native", "pino", "pino-pretty", "thread-stream"],
  });
  const stdout = execFileSync("node", [path.join(outDir, "route-registry.cjs")], {
    cwd: apiDir,
    env: { ...process.env, NODE_ENV: "production" },
    encoding: "utf8",
  });
  const line = stdout.split("\n").find((l) => l.startsWith("REGISTRY:"));
  if (!line) throw new Error("registry dump produced no output (bundled entry crashed?)\n" + stdout);
  return JSON.parse(line.slice("REGISTRY:".length));
}

const capture = process.argv.includes("--capture");
const registry = await dumpRegistry();

if (capture) {
  writeFileSync(baselinePath, JSON.stringify(registry, null, 1) + "\n");
  console.log(`captured baseline: ${registry.length} routes -> ${path.relative(repoRoot, baselinePath)}`);
  process.exit(0);
}

let baseline;
try {
  baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
} catch {
  console.error("no baseline found — run with --capture first");
  process.exit(2);
}

const key = (row) => `${row[0]} ${row[1]}`;
const baselineMap = new Map(baseline.map((r) => [key(r), r[2]]));
const registryMap = new Map(registry.map((r) => [key(r), r[2]]));

let failed = 0;
for (const r of baseline) {
  if (!registryMap.has(key(r))) { console.error(`  ✗ MISSING route ${key(r)}`); failed += 1; }
}
for (const r of registry) {
  if (!baselineMap.has(key(r))) { console.error(`  ✗ NEW route    ${key(r)}`); failed += 1; }
}
for (const r of baseline) {
  const after = registryMap.get(key(r));
  if (after !== undefined && after !== r[2]) {
    console.error(`  ✗ STACK CHANGED ${key(r)}`);
    console.error(`      before: ${r[2]}`);
    console.error(`      after:  ${after}`);
    failed += 1;
  }
}
console.log(
  failed === 0
    ? `route-registry: ${registry.length}/${baseline.length} routes, stacks identical — PASS`
    : `route-registry: ${failed} mismatch(es) — FAIL`,
);
process.exit(failed === 0 ? 0 : 1);
