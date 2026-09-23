/** Focused queue/bot opt-in smoke. Start a local API with RATE_LIMIT_PROFILE=test,
 * then run PORT=8091 node scripts/smoke-quick-bots.mjs. Never aim at production. */
import assert from 'node:assert/strict';
const base = `http://127.0.0.1:${process.env.PORT || 8091}/api`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const call = async (path, token, method = 'GET', body) => {
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
  return { status: response.status, data: await response.json() };
};
const login = async (suffix) => {
  const response = await call('/auth/guest', null, 'POST', { displayName: `سینا ${suffix} ${Date.now().toString().slice(-5)}` });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.data;
};
const [casual, ranked, departing] = await Promise.all(['الف', 'ب', 'ج'].map(login));
for (const [player, isRanked] of [[casual, false], [ranked, true], [departing, false]]) {
  assert.equal((await call('/quick-match/join', player.token, 'POST', { ranked: isRanked })).status, 200);
}
assert.equal((await call('/quick-match/play-bots', casual.token, 'POST')).status, 409, 'no bot game before five seconds');
await pause(5200);
assert.equal((await call('/quick-match/play-bots', ranked.token, 'POST')).status, 409, 'ranked never gets bots');
assert.equal((await call('/quick-match/leave', departing.token, 'POST')).status, 200);
assert.equal((await call('/quick-match/play-bots', departing.token, 'POST')).status, 409, 'former queue member cannot start bots');
const match = await call('/quick-match/play-bots', casual.token, 'POST');
assert.equal(match.status, 200, JSON.stringify(match.data));
assert.equal(match.data.inQueue, false);
assert.ok(match.data.roomId);
const state = await call(`/tables/${match.data.roomId}/state`, casual.token);
assert.equal(state.status, 200);
assert.equal(state.data.players.filter((player) => player.isBot).length, 3);
assert.equal(state.data.ranked, 0);
assert.equal(state.data.hand.length, 5);
assert.equal((await call('/quick-match/play-bots', casual.token, 'POST')).status, 409, 'repeat cannot create another match');
assert.equal((await call('/quick-match/leave', ranked.token, 'POST')).status, 200);
console.log('PASS: 5-second casual opt-in, 3 bots, no early/ranked/left/repeat offers');
const humans = await Promise.all(['د', 'ه', 'و', 'ز'].map(login));
for (const human of humans) assert.equal((await call('/quick-match/join', human.token, 'POST', { ranked: false })).status, 200);
const matched = await Promise.all(humans.map((human) => call('/quick-match/status', human.token)));
assert.ok(matched.every((response) => response.data.roomId && response.data.roomId === matched[0].data.roomId));
assert.equal((await call(`/tables/${matched[0].data.roomId}/state`, humans[0].token)).data.players.filter((player) => player.isBot).length, 0);
console.log('PASS: normal four-human quick matching remains unchanged');
