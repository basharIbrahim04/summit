// Run: node logic.test.mjs
import assert from 'node:assert/strict';
import * as L from './logic.js';
const eq = assert.deepEqual;
eq(L.logicalDay(new Date(2026, 11, 23, 0, 30)), '2026-12-22');
eq(L.logicalDay(new Date(2026, 11, 23, 4, 0)), '2026-12-23');
eq(L.addDays('2026-12-31', 1), '2027-01-01');
eq(L.sleepMins('23:30', '07:00'), 450);
eq(L.sleepMins('01:00', '08:15'), 435);
eq(L.isDue('23:00', new Date(2026, 11, 23, 0, 30)), true);
eq(L.isDue('13:00', new Date(2026, 11, 23, 12, 59)), false);
const full = { morning: {}, breakfast: {}, lunch: {}, dinner: {} };
eq(L.streak({ '2026-12-20': full, '2026-12-21': full }, '2026-12-22'), 2);
eq(L.streak({ '2026-12-20': full, '2026-12-22': full }, '2026-12-22'), 1);
eq(L.streak({}, '2026-12-22'), 0);
const t = (o) => ({ date: '2026-12-21', repeat: 'none', done: [], ...o }); // a Monday
eq(L.taskOn(t(), '2026-12-22', '2026-12-22'), true);
eq(L.taskOn(t(), '2026-12-23', '2026-12-22'), false);
eq(L.taskOn(t({ done: ['2026-12-21'] }), '2026-12-22', '2026-12-22'), false);
eq(L.taskOn(t({ repeat: 'weekly' }), '2026-12-28', '2026-12-22'), true);
eq(L.taskOn(t({ repeat: 'weekdays' }), '2026-12-26', '2026-12-26'), false);
eq(L.taskOn(t({ repeat: 'daily' }), '2026-12-20', '2026-12-22'), false);
eq(L.billDue({ day: 31 }, '2027-02'), '2027-02-28');
eq(L.shiftMonth('2026-12', 1), '2027-01');
eq(L.sum([0.1, 0.2]), 0.3);
const cal = L.ics([{ id: 'a', title: 'Buy milk, eggs; ' + '❄️'.repeat(30), date: '2026-12-26', time: '08:30', repeat: 'weekdays' }]);
assert(cal.includes('DTSTART:20261228T083000') && cal.includes('milk\\, eggs\\;'));
assert(cal.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
console.log('all logic checks pass');

const { sceneAt, season, festive, sunTimes } = await import('./scene.js');
eq([0, 2, 5, 8, 11].map(m => season(new Date(2026, m, 1))), ['winter', 'spring', 'summer', 'autumn', 'winter']);
eq([[11, 1], [0, 6], [0, 7], [10, 30]].map(([m, d]) => festive(new Date(2026, m, d))), [true, true, false, false]);
const len = m => { const s = sunTimes(new Date(2026, m, 21)); return s.set - s.rise; };
assert(len(5) > len(2) && len(2) > len(11));
for (let m = 0; m < 12; m++) for (let q = 0; q < 1440; q++) { // every minute of a day in every month is paintable
  const s = sceneAt(new Date(2026, m, 15, 0, q));
  assert(s.sky.every(c => /^#[0-9a-f]{6}$/.test(c)) && [s.land, s.haze, s.night, s.x, s.y].every(Number.isFinite) && s.x < 95 && s.y >= 22 && s.y <= 46);
}
eq([0, 13].map(h => Math.round(sceneAt(new Date(2026, 5, 15, h)).night)), [1, 0]);
console.log('all scene checks pass');
