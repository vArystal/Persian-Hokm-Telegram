/** REM-003 (BUG-003): simultaneous-Elo order-independence regression. Run from repo root with:
 * artifacts/api-server/node_modules/esbuild/bin/esbuild scripts/elo-order-test.ts --bundle --packages=external --platform=node --format=esm --outfile=artifacts/api-server/dist/elo-order-check.mjs
 * node artifacts/api-server/dist/elo-order-check.mjs
 * rm artifacts/api-server/dist/elo-order-check.mjs
 *
 * Covers TEST-003: no seat-order permutation test existed for the ranked
 * settlement. The engine fixes seat order, so the permutation is exercised
 * directly against the settlement arithmetic (applyWin +12 / applyLoss −8 /
 * floor 0 / eloDelta), with the OLD sequential-read model kept in-file to
 * prove this test detects the bug it locks out.
 */
import assert from 'node:assert/strict';
import { eloDelta, expectedScore, ELO_K_FACTOR } from '../artifacts/api-server/src/game/elo';

type Seat = { id: string; team: 'blue' | 'red' };
const seats: Seat[] = [
  { id: 'A', team: 'blue' }, // rating 1200
  { id: 'B', team: 'blue' }, // rating 1000
  { id: 'C', team: 'red' },  // rating 1400
  { id: 'D', team: 'red' },  // rating  800
];
const startRatings: Record<string, number> = { A: 1200, B: 1000, C: 1400, D: 800 };
const winnerTeam: Seat['team'] = 'blue';

/** One settlement pass. `sequentialReads: true` reproduces the OLD buggy
 * model: opponent and own ratings are read from the live (already mutated)
 * objects during the loop. `false` = REM-003 snapshot model. */
function settle(order: Seat[], sequentialReads: boolean): Record<string, number> {
  const live: Record<string, number> = { ...startRatings };
  const snapshot: Record<string, number> = { ...startRatings };
  const read = (id: string) => (sequentialReads ? live[id] : snapshot[id]);
  for (const seat of order) {
    const won = seat.team === winnerTeam;
    // applyWin / applyLoss semantics (players.ts) — unchanged by REM-003.
    live[seat.id] = won ? live[seat.id] + 12 : Math.max(0, live[seat.id] - 8);
    const opponents = seats.filter((other) => other.team !== seat.team).map((other) => read(other.id));
    const delta = eloDelta(read(seat.id), opponents, won);
    live[seat.id] = Math.max(0, live[seat.id] + delta);
  }
  return live;
}

const permutations = <T,>(items: T[]): T[][] =>
  items.length <= 1 ? [items] : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));

// 1. REM-003 model: identical final ratings for EVERY processing order.
const baseline = settle(seats, false);
for (const order of permutations(seats)) {
  assert.deepEqual(settle(order, false), baseline, `snapshot model must be order-independent for order ${order.map((s) => s.id).join('')}`);
}
console.log('PASS  snapshot model: all 24 seat-order permutations yield identical final ratings');
console.log(`      final ratings: ${JSON.stringify(baseline)}`);

// 2. The OLD sequential-read model is order-dependent for these ratings —
// proves this test detects the bug it replaced.
const oldResults = permutations(seats).map((order) => JSON.stringify(settle(order, true)));
assert.notEqual(new Set(oldResults).size, 1, 'old model should have been order-dependent');
console.log(`PASS  old sequential model reproduces BUG-003: ${new Set(oldResults).size} distinct outcomes across 24 orders (order-dependent)`);

// 3. Analytic assertion: hand-computed deltas from the raw Elo formula.
for (const seat of seats) {
  const opponents = seats.filter((other) => other.team !== seat.team).map((other) => startRatings[other.id]);
  const avg = opponents.reduce((sum, r) => sum + r, 0) / opponents.length;
  for (const won of [true, false]) {
    const expected = 1 / (1 + 10 ** ((avg - startRatings[seat.id]) / 400));
    const analytic = Math.round(32 * ((won ? 1 : 0) - expected));
    assert.equal(eloDelta(startRatings[seat.id], opponents, won), analytic, `analytic delta mismatch for ${seat.id} won=${won}`);
    assert.equal(expectedScore(startRatings[seat.id], avg), expected);
  }
}
console.log('PASS  analytic: eloDelta matches the raw Elo formula for every seat and result');
console.log(`      win deltas  A:${eloDelta(1200, [1400, 800], true)} B:${eloDelta(1000, [1400, 800], true)} C:${eloDelta(1400, [1200, 1000], true)} D:${eloDelta(800, [1200, 1000], true)}`);

// 4. Reversed winner is the mirror image within ±1 rounding: for each seat,
// eloDelta(win) + eloDelta(loss) === K ± 1 (the win gains what the loss
// gives back, modulo rounding at Math.round boundaries).
for (const seat of seats) {
  const opponents = seats.filter((other) => other.team !== seat.team).map((other) => startRatings[other.id]);
  const win = eloDelta(startRatings[seat.id], opponents, true);
  const loss = eloDelta(startRatings[seat.id], opponents, false);
  assert.ok(Math.abs(win + Math.abs(loss) - ELO_K_FACTOR) <= 1,
    `win/loss deltas should mirror within ±1 of K for ${seat.id}: ${win}/${loss}`);
}
console.log('PASS  reversed-winner deltas mirror each other within ±1 rounding');

console.log('\nELO ORDER-INDEPENDENCE TESTS: 4 passed, 0 failed');
