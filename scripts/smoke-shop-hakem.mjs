/** Fast isolated regression: admin delivery -> inventory -> equip -> live match,
 * and five-card Hokm deal -> trump -> full hand. Requires a local test server.
 * Never run against production: this creates guest accounts and purchase requests.
 */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
const base = process.env.HOKM_API ?? 'http://localhost:8091';
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base)) throw new Error('Local test server only');
async function api(path, token, method = 'GET', body) {
  const res = await fetch(`${base}/api${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(data)}`);
  return data;
}
const run = String(Date.now() % 100000);
const guests = await Promise.all(['آزمایشگر', 'هم‌تیمی', 'حریفِ اول', 'حریفِ دوم'].map((n) => api('/auth/guest', null, 'POST', { displayName: `${n}${run}` })));
const [buyer, ...others] = guests;
const playerId = buyer.player.id;
const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: `test-${run}`, user: JSON.stringify({ id: 777, first_name: 'مدیر تست' }) });
const key = createHmac('sha256', process.env.TELEGRAM_BOT_TOKEN ?? '12345:LOCAL_TEST_ONLY').update('WebAppData').digest();
params.set('hash', createHmac('sha256', key).update([...params.entries()].map(([k,v]) => `${k}=${v}`).sort().join('\n')).digest('hex'));
const admin = await api('/auth/telegram', null, 'POST', { initData: params.toString() });
const adminToken = admin.token;
const catalog = await api('/shop/catalog', buyer.token);
const backed = catalog.filter((item) => ['میز','پشت کارت'].includes(item.category));
assert.equal(backed.length, 8); // the ninth table is VIP-only and hidden from guests
for (const item of backed) {
  // 28ca69d switched shop art to original SVGs — assert against the
  // catalog's own image path instead of a hardcoded extension.
  assert.match(item.image, new RegExp(`^/shop/${item.id}\\.(svg|png)$`));
  const image = await fetch(`${base}${item.image}`);
  assert.equal(image.status, 200, `asset ${item.id}`);
  assert.match(image.headers.get('content-type') ?? '', /image\/(png|svg\+xml)/);
}
const vipImage = await fetch(`${base}/shop/table-persian-garden.png`);
assert.equal(vipImage.status, 200);
console.log('All 9 actual table/card-back files served, including VIP art');
async function grantAndEquip(itemId) {
  // Warm the ownership cache before admin delivery, reproducing the original bug.
  await api('/shop/catalog', buyer.token);
  await api('/profile/inventory', buyer.token);
  const created = await api('/purchases/requests', buyer.token, 'POST', { productKey: itemId, currency: 'MANUAL' });
  for (const status of ['contacted','approved','completed']) {
    await api(`/admin/purchase-requests/${created.requestCode}/status`, adminToken, 'POST', { status });
  }
  const [owned, inventory] = await Promise.all([api('/shop/catalog', buyer.token), api('/profile/inventory', buyer.token)]);
  assert.equal(owned.find((i) => i.id === itemId)?.owned, true);
  assert.equal(inventory.items.find((i) => i.id === itemId)?.owned, true);
  const equipped = await api('/profile/equip', buyer.token, 'POST', { itemId });
  return equipped;
}
let equipped = await grantAndEquip('back-hafez');
assert.equal(equipped.equippedCardBack, 'back-hafez');
console.log('Admin-delivered card back is owned and equippable immediately');
equipped = await grantAndEquip('table-kashan');
assert.equal(equipped.equippedTable, 'table-kashan');
console.log('Admin-delivered table is owned and equippable immediately');
const beforeBuy = await api('/profile/me', buyer.token);
const bought = await api('/shop/items/chat-tea/purchase', buyer.token, 'POST', { currency: 'coins' });
assert.equal(bought.coins, beforeBuy.coins - 500);
assert.equal((await api('/profile/inventory', buyer.token)).items.find((item) => item.id === 'chat-tea')?.owned, true);
assert.equal((await api('/profile/equip', buyer.token, 'POST', { itemId: 'chat-tea' })).equippedChatBubble, 'chat-tea');
console.log('Coin purchase credits inventory, deducts the price, and equips');
const room = await api('/rooms', buyer.token, 'POST', { name: `میز آرت ${run}`, mode: 'classic', stake: 0 });
for (const guest of others) await api(`/rooms/${room.id}/join`, guest.token, 'POST');
for (const guest of guests) await api(`/rooms/${room.id}/ready`, guest.token, 'POST', { ready: true });
await api(`/rooms/${room.id}/start`, buyer.token, 'POST');
let view = await api(`/tables/${room.id}/state`, buyer.token);
assert.equal(view.awaitingTrump, true);
assert.equal(view.hand.length, 5);
assert.equal(view.players.every((p) => p.cardCount === 5), true);
assert.equal(view.players.find((p) => p.playerId === playerId)?.equippedCardBack, 'back-hafez');
console.log('Hâkem decision reveals only five cards; live seat carries real card-back id');
// Change card-back after match start; current seats must update as well.
const again = await grantAndEquip('back-kilim');
assert.equal(again.equippedCardBack, 'back-kilim');
view = await api(`/tables/${room.id}/state`, others[0].token);
assert.equal(view.players.find((p) => p.playerId === playerId)?.equippedCardBack, 'back-kilim');
console.log('Newly equipped card back reaches an already running game');
const hakem = guests.find((p) => p.player.id === view.hakemId);
view = await api(`/tables/${room.id}/trump`, hakem.token, 'POST', { suit: 'دل' });
assert.equal(view.hand.length, 13);
assert.equal(view.players.every((p) => p.cardCount === 13), true);
console.log('After trump, all 13 cards are visible to their respective players');
console.log('PASS: shop -> admin grant -> inventory -> equip -> live match; five -> thirteen');
