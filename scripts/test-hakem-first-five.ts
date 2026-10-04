/** Pure engine regression. Run from repo root with:
 * artifacts/api-server/node_modules/esbuild/bin/esbuild scripts/test-hakem-first-five.ts --bundle --packages=external --platform=node --format=esm --outfile=artifacts/api-server/dist/first-five-check.mjs
 * node artifacts/api-server/dist/first-five-check.mjs
 * rm artifacts/api-server/dist/first-five-check.mjs
 */
import assert from 'node:assert/strict';
import { createMatch, chooseTrump, nextHand, viewFor, RANK_VALUES, RANKS } from '../artifacts/api-server/src/game/matches';
import { placeBid, startShelemBidding, nextHandShelem } from '../artifacts/api-server/src/game/shelem';
import { bestTrumpSuit } from '../artifacts/api-server/src/game/bot';
const members = Array.from({ length: 4 }, (_, seat) => ({ playerId: `test-${seat}`, displayName: `test ${seat}`, seat, isBot: seat > 0 }));
const game = createMatch({ tableId: 'test-first-five', roomName: 'local-only', code: 'TEST', mode: 'classic', stake: 0, members });
const hakem = game.hakemId!;
const first = game.hands[hakem].slice(0, 5);
const remaining = game.hands[hakem].slice(5);
// Force a disagreement: first five say دل; remaining eight say پیک.
game.hands[hakem] = [...first.map((card) => ({ ...card, suit: 'دل' })), ...remaining.map((card) => ({ ...card, suit: 'پیک' }))];
const before = viewFor(game, hakem, () => true);
assert.equal(before.hand.length, 5);
assert.deepEqual(before.hand.map((card) => card.id), first.map((card) => card.id));
assert.equal(before.players.every((seat) => seat.cardCount === 5), true);
assert.equal(bestTrumpSuit(game, hakem), 'دل', 'bot uses ONLY the first five');
assert.equal(viewFor(game, 'test-1', () => true).hand.length, 5);
assert.equal(viewFor(game, null, () => true).hand.length, 0);
chooseTrump(game, hakem, 'دل');
assert.equal(viewFor(game, hakem, () => true).hand.length, 13);
assert.equal(viewFor(game, 'test-1', () => true).hand.length, 13);
game.status = 'پایان دست'; game.winners = 'blue'; game.matchWinner = null;
nextHand(game);
assert.equal(viewFor(game, game.hakemId, () => true).hand.length, 5, 'each subsequent hand starts with five');
const shelem = createMatch({ tableId: 'test-shelem-unaffected', roomName: 'local-only', code: 'TEST2', mode: 'shelem', stake: 0, members });
assert.equal(viewFor(shelem, shelem.hakemId, () => true).hand.length, 13, 'Shelem rules unchanged');

// --- REM-001: Shelem deck unification ----------------------------------
// Every Shelem deal (first, post-all-pass-redeal, post-next-hand) must carry
// Persian rank keys that RANK_VALUES understands, so trick resolution, bots
// and timeout auto-play stay value-correct past hand 1.
assert.ok(RANKS.every((rank) => Number.isFinite(RANK_VALUES[rank])), 'boot invariant: RANK_VALUES covers every RANK');
const assertPersianDeal = (label: string, match: ReturnType<typeof createMatch>, expectedHandNumber: number) => {
  assert.equal(match.handNumber, expectedHandNumber, `${label}: handNumber is ${expectedHandNumber}`);
  for (const seat of match.players) {
    const hand = match.hands[seat.playerId] ?? [];
    assert.equal(hand.length, 13, `${label}: seat ${seat.seat} holds 13 cards`);
    for (const card of hand) {
      assert.ok((RANKS as readonly string[]).includes(card.rank), `${label}: Persian rank on ${card.id} (got "${card.rank}")`);
      assert.notEqual(RANK_VALUES[card.rank], undefined, `${label}: RANK_VALUES covers "${card.rank}"`);
      assert.ok(card.id === `${card.suit}-${card.rank}`, `${label}: canonical id format on ${card.id}`);
    }
  }
};

startShelemBidding(shelem);
assertPersianDeal('shelem first deal', shelem, 1);

// all four seats pass -> deal thrown in, fresh Persian deck
for (let i = 0; i < 4; i += 1) {
  await placeBid(shelem, shelem.bidding!.currentBidderId!, { pass: true });
}
assert.equal(shelem.bidding!.allPassedRedeals, 1, 'all-pass threw the deal in');
assert.equal(shelem.handNumber, 1, 'redeal does not consume the hand');
assertPersianDeal('after all-pass redeal', shelem, 1);

// conclude the auction at 7 so the hand can rotate
await placeBid(shelem, shelem.bidding!.currentBidderId!, { amount: 7 });
while (shelem.bidding!.status === 'open') {
  await placeBid(shelem, shelem.bidding!.currentBidderId!, { pass: true });
}
assert.equal(shelem.bidding!.status, 'concluded', 'auction concluded at 7');

// rotate to hand 2 -> same Persian value semantics
shelem.status = 'پایان دست';
shelem.winners = 'blue';
shelem.matchWinner = null;
await nextHandShelem(shelem);
assertPersianDeal('shelem hand 2', shelem, 2);

console.log('PASS first five, bot first-five choice, privacy, post-trump reveal, next hand,');
console.log('PASS REM-001 Shelem: Persian deck on first deal, post-redeal, and hand 2');
