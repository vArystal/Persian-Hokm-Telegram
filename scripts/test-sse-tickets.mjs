/**
 * Finding #7 unit probe: SSE ticket semantics in-process (no server needed).
 * Bundles src/lib/sse-tickets.ts with esbuild, then checks single-use,
 * TTL expiry, per-player outstanding cap, and lazy sweep behavior.
 * Run: node scripts/test-sse-tickets.mjs
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const outDir = mkdtempSync(path.join(tmpdir(), "sse-tickets-"));
const bundle = path.join(outDir, "sse-tickets.cjs");

try {
  execFileSync(
    path.join(repo, "artifacts/api-server/node_modules/.bin/esbuild"),
    [
      path.join(repo, "artifacts/api-server/src/lib/sse-tickets.ts"),
      "--bundle", "--platform=node", "--format=cjs",
      `--outfile=${bundle}`,
    ],
    { stdio: "pipe" },
  );
  const { issueSseTicket, consumeSseTicket } = createRequire(import.meta.url)(bundle);

  const realNow = Date.now;
  let clockSkewMs = 0;
  Date.now = () => realNow() + clockSkewMs;

  let failures = 0;
  const ok = (label) => console.log(`  ✓ ${label}`);
  const fail = (label, detail) => { failures += 1; console.error(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`); };

  // 1. mint + consume returns the player
  const { ticket, expiresInSec } = issueSseTicket("player-a");
  if (ticket.length === 64 && expiresInSec === 60) ok("mint returns a 64-hex ticket with a 60s TTL");
  else fail("mint shape wrong", `len=${ticket.length} ttl=${expiresInSec}`);
  if (consumeSseTicket(ticket) === "player-a") ok("consume redeems the owning player");
  else fail("consume must return the player");

  // 2. single-use
  if (consumeSseTicket(ticket) === null) ok("second consume is rejected (single-use)");
  else fail("ticket replay must fail");
  if (consumeSseTicket("garbage") === null) ok("unknown ticket rejected");

  // 3. TTL expiry
  const expiring = issueSseTicket("player-b").ticket;
  clockSkewMs = 61_000;
  if (consumeSseTicket(expiring) === null) ok("ticket is rejected after its 60s TTL");
  else fail("expired ticket must not redeem");

  // 4. per-player outstanding cap (5) + lazy sweep frees the slots
  clockSkewMs = 0;
  const minted = [];
  for (let i = 0; i < 5; i += 1) minted.push(issueSseTicket("player-c").ticket);
  const sixth = issueSseTicket("player-c");
  if (minted.every(Boolean) && sixth.ticket === "") ok("6th outstanding mint is refused (cap 5)");
  else fail("per-player cap not enforced", `sixth=${sixth.ticket.slice(0, 8)}`);
  // consume one, then a new mint is allowed again
  if (consumeSseTicket(minted[0]) !== "player-c") fail("consume after cap must work");
  const again = issueSseTicket("player-c");
  if (again.ticket) ok("consuming one ticket frees the per-player slot");
  else fail("slot not freed after consume");
  // lazy sweep: let all outstanding expire, one more mint must succeed
  clockSkewMs = 61_000;
  const afterSweep = issueSseTicket("player-c");
  if (afterSweep.ticket) ok("lazy sweep frees expired tickets' slots");
  else fail("sweep failed to free slots");

  // 5. players are isolated
  clockSkewMs = 0;
  const tA = issueSseTicket("player-d").ticket;
  const tB = issueSseTicket("player-e").ticket;
  if (consumeSseTicket(tA) === "player-d" && consumeSseTicket(tB) === "player-e") ok("tickets resolve to their own player");
  else fail("player isolation broken");

  console.log(failures === 0 ? "sse-tickets: ALL PASSED ✅" : `sse-tickets: ${failures} FAILED ❌`);
  process.exit(failures === 0 ? 0 : 1);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
