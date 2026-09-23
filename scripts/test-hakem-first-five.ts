/** Pure engine regression. Run from repo root with:
 * artifacts/api-server/node_modules/esbuild/bin/esbuild scripts/test-hakem-first-five.ts --bundle --packages=external --platform=node --format=esm --outfile=artifacts/api-server/dist/first-five-check.mjs
 * node artifacts/api-server/dist/first-five-check.mjs
 * rm artifacts/api-server/dist/first-five-check.mjs
 */
import assert from 'node:assert/strict';
import { createMatch, chooseTrump, nextHand, viewFor } from '../artifacts/api-server/src/game/matches';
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
console.log('PASS first five, bot first-five choice, privacy, post-trump reveal, next hand, Shelem');
