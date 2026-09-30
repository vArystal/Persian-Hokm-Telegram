import assert from 'node:assert/strict';
import { iranMidnight, iranDate, festivalCalendar } from '../artifacts/api-server/src/lib/iran-calendar';
import { currentTournamentSeason, joinTournament, awardTournamentPoints, weeklyTournament, settleSeasonPrizes, resolveTournamentSeason } from '../artifacts/api-server/src/lib/economy';
import { initPersistence, saveProfile, listTournamentEntries } from '../artifacts/api-server/src/lib/persistence';
import { playerStore } from '../artifacts/api-server/src/auth/players';
await initPersistence();
const p = await playerStore.createGuest('آرش آزمون جشن ' + String(Date.now()).slice(-5));
p.coins = 10000; // Explicit local fixture balance, never a production grant.
await saveProfile(p);
const weekly = currentTournamentSeason(new Date('2026-09-30T12:00:00Z'));
assert.ok(weekly.id.startsWith('season-'));
const yalda = currentTournamentSeason(new Date(iranMidnight(iranDate().year + 1,9,30).getTime()+12*3600000));
assert.equal(yalda.accent,'yalda');
assert.equal(festivalCalendar(new Date(yalda.startsAt)).active?.key,'yalda');
await joinTournament(p,weekly);await awardTournamentPoints(weekly,[p.id],14);
await joinTournament(p,yalda);await awardTournamentPoints(yalda,[p.id],10);
assert.equal((await weeklyTournament(p.id,p.displayName,weekly)).myPoints,14);
assert.equal((await weeklyTournament(p.id,p.displayName,yalda)).myPoints,10);
assert.equal((await listTournamentEntries()).filter(e=>e.playerId===p.id).length,2);
const coins=p.coins;await settleSeasonPrizes(yalda,()=>p);assert.equal(p.coins,coins,'future festival must not pay early');
const oldDefinition=resolveTournamentSeason(`festival-${iranDate().year - 1}-yalda`)!;
// Unique ended-period fixture avoids altering another local test entrant.
const oldFestival={...oldDefinition,id:`fixture-ended-${p.id}`};
await joinTournament(p,oldFestival);await awardTournamentPoints(oldFestival,[p.id],14);await saveProfile(p);
const before=p.coins;await settleSeasonPrizes(oldFestival,()=>p);assert.equal(p.coins,before+2500);
await settleSeasonPrizes(oldFestival,()=>p);assert.equal(p.coins,before+2500,'duplicate settle');
console.log('PASS weekly/festival isolation, persisted history, point awards, no early prizes, real 2500 prize, idempotent settle');
process.exit(0);
