import assert from 'node:assert/strict';
import { iranDate, iranMidnight, festivalsForYear, festivalCalendar } from '../artifacts/api-server/src/lib/iran-calendar';
for (const year of [1403,1404,1405,1406]) {
  const events = festivalsForYear(year);
  assert.equal(events.length,6);
  for (const event of events) {
    assert.equal(iranDate(new Date(event.startsAt)).year,year);
    assert.equal(festivalCalendar(new Date(event.startsAt)).active?.key,event.key);
    assert.notEqual(festivalCalendar(new Date(Date.parse(event.startsAt)-1)).active?.key,event.key);
    assert.notEqual(festivalCalendar(new Date(event.endsAt)).active?.key,event.key);
  }
  const fire = events.find(event=>event.key==='chaharshanbe')!;
  assert.equal(new Date(Date.parse(fire.startsAt)+12*3600000).getUTCDay(),2);
}
assert.equal(festivalCalendar(new Date('2026-09-30T11:45:00Z')).active,undefined);
assert.equal(iranMidnight(1405,9,30).toISOString(),'2026-12-20T20:30:00.000Z');
assert.equal(iranMidnight(1404,1,1).toISOString(),'2025-03-20T20:30:00.000Z');
assert.doesNotThrow(()=>iranMidnight(1403,12,30));
assert.throws(()=>iranMidnight(1404,12,30));
console.log('PASS 4 Solar Hijri years, leap Esfand, Tehran boundaries, Chaharshanbe Suri Tuesday, no September Yalda');
