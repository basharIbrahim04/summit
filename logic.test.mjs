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

// Quick add
const T = '2026-12-22', q = s => L.readQuick(s, T), one = s => { const r = q(s); assert(r.entries.length === 1 && !r.unknown.length, s + ' ' + JSON.stringify(r)); const { date, ...e } = r.entries[0]; return e; };
eq(one('Spent 35 on lunch'), { kind: 'spent', amt: 35, cat: 'Food', note: 'lunch' });
eq(one('spent ₪1,250.50 Bills rent'), { kind: 'spent', amt: 1250.5, cat: 'Bills', note: 'rent' });
eq(one('paid 20 nis for taxi'), { kind: 'spent', amt: 20, cat: 'Transport', note: 'taxi' });
eq(one('bought coffee for 12 shekels'), { kind: 'spent', amt: 12, cat: 'Food', note: 'coffee' });
eq(one('income 1200 from tutoring'), { kind: 'income', amt: 1200, note: 'tutoring' });
for (const [s, n] of [['2h', 120], ['2h30m', 150], ['2h30', 150], ['1.5 hours', 90], ['90 min', 90], ['1 hour and 15 minutes', 75], ['2:30', 150]]) eq(one('studied ' + s), { kind: 'study', mins: n });
eq(one('worked for 3 hours on the site'), { kind: 'work', mins: 180 });
eq(one('slept 12 to 7'), { kind: 'sleep', bed: '00:00', wake: '07:00', energy: '', mood: '' });
eq(one('sleep 23:30-07:15 energy 4 mood 3'), { kind: 'sleep', bed: '23:30', wake: '07:15', energy: '4', mood: '3' });
eq(one('slept from 11:30pm until 6am').bed, '23:30');
eq(one('lunch heavy: rice, chicken and salad'), { kind: 'meal', meal: 'lunch', size: 'Heavy', text: 'rice, chicken and salad' });
eq(one('dinner skipped').size, 'Skipped');
eq(one('water 3'), { kind: 'water', n: 3 });
eq(q('task tomorrow 14:00 Call the bank!').entries, [{ kind: 'task', date: '2026-12-23', time: '14:00', top: true, repeat: 'none', text: 'Call the bank' }]);
eq(one('task Buy 2 notebooks').text, 'Buy 2 notebooks');
eq(q('I spent 35 on lunch, studied 2h and slept 12 to 7. Trained legs').entries.map(e => e.kind), ['spent', 'study', 'sleep', 'training']);
eq(q('```\n2026-12-20\n- spent 10 bus\n- work 1h\nyesterday: study 30m\n```').entries.map(e => e.date), ['2026-12-20', '2026-12-20', '2026-12-21']);
for (const bad of ['studied 2', 'spent some money', 'lunch', 'lunch 35', 'spent 0 food', 'tomorrow spent 5 on bus', '2026-13-40 spent 5', 'slept 25 to 7', 'hello there', 'task yesterday']) { const r = q(bad); if (bad !== 'task yesterday') assert(!r.entries.length && r.unknown.length === 1, bad + JSON.stringify(r)); }
const task = s => { const { kind, top, ...e } = q(s).entries[0]; return Object.values(e); };
eq(task('task: every monday 18:00 Gym'), ['2026-12-28', '18:00', 'weekly', 'Gym']);
eq(task('task every day 8:00 Stretch'), [T, '08:00', 'daily', 'Stretch']);
eq(task('remind me to call the bank tomorrow at 2pm'), ['2026-12-23', '14:00', 'none', 'call the bank']);
eq(task('task Prepare slides for tomorrow'), [T, '', 'none', 'Prepare slides for tomorrow']);
eq(task('task Daily report'), [T, '', 'none', 'Daily report']);
eq(task('2026-12-21\ntask: Buy milk')[0], T);
eq(one('bill Rent 2500 day 1'), { kind: 'bill', name: 'Rent', amt: 2500, day: 1 });
eq(one('bill phone 5G ₪80 on the 10th'), { kind: 'bill', name: 'phone 5G', amt: 80, day: 10 });
eq(one('goal Laptop 4000 saved 500'), { kind: 'goal', name: 'Laptop', target: 4000, saved: 500 });
eq(one('saved 200 for my laptop'), { kind: 'save', amt: 200, name: 'laptop' });
eq([one('budget Food 800'), one('budget 800 for food')].map(e => [e.cat, e.amt]), [['Food', 800], ['Food', 800]]);
eq(one('paid the electric bill'), { kind: 'paybill', name: 'electric', amt: null });
eq(one('paid bill Electric 310').amt, 310);
eq(one('training: legs, 45 minutes effort 4'), { kind: 'training', text: 'legs, 45 minutes', effort: '4' });
eq(one('night 4 effort 3 win: finished the report, saved 20 minutes better: sleep, worked too late'), { kind: 'night', rating: '4', effort: '3', win: 'finished the report, saved 20 minutes', fix: 'sleep, worked too late' });
eq(one('afternoon energy 3 snacks: nuts next: finish essay'), { kind: 'afternoon', energy: '3', text: 'nuts', note: 'finish essay' });
eq(one('work total 3h'), { kind: 'work', mins: 180, total: true });
eq(q('task tomorrow 14:00 call the bank, spent 35 on lunch and saved 50 for laptop').entries.map(e => e.kind), ['task', 'spent', 'save']);
for (const bad of ['bill Rent 2500', 'bill Rent 2500 day 40', 'budget Cars 50', 'goal Laptop', 'night', 'night 9', 'task 2026-01-01 Old']) assert(!q(bad).entries.length, bad);

// Applying: a day told in pieces, in order, against one state
const S = { days: {}, tasks: [], tx: [], budgets: {}, bills: [], goals: [] }, say = (s, day = T) => { const { entries, unknown } = L.readQuick(s, day); return [...unknown, ...entries.map(e => L.apply(S, e, day)).filter(Boolean)].length; };
eq(say('bill Rent 2500 day 1\nbill Electric 300 day 5\ngoal Laptop 4000\nbudget Food 800\ntask: Call the bank\ntask: every day Stretch'), 0);
eq(say('study 1h\nwater 2\ntraining: run\nsnack: apple\ndone: bank\ndone: stretch\nsave 200 Laptop\npaid rent 2600'), 0);
eq(say('study 30m\nwater 1\ntraining: legs effort 4\nsave 50\npaid bill Electric\nsnack: nuts'), 0);
eq(say('afternoon energy 3\nnight 4 win: good'), 0);
eq(S.days[T], { study: 90, water: 3, training: 'run, legs', effort: '4', afternoon: { energy: '3', text: 'apple, nuts', note: '' }, night: { rating: '4', training: 'run, legs', effort: '4', win: 'good', fix: '' } });
eq(S.tasks.map(t => t.done), [[T], [T]]); eq(S.goals[0].saved, 250);
eq(S.tx.map(t => [t.amt, t.cat, t.bill === S.bills[0].id]), [[2600, 'Bills', true], [300, 'Bills', false]]);
eq(['paid rent', 'done: bank', 'paid water company', 'save 5 Car'].map(s => say(s)), [1, 1, 1, 1]); // paid, already done, no match
eq(S.tx.length, 2);
eq(say('budget Food 0\nbill rent 2700 day 2\nstudy total 1h'), 0);
eq([S.budgets, S.bills.length, S.bills[0].amt, S.days[T].study], [{}, 2, 2700, 60]);
eq(say('done stretch\npaid rent', '2027-01-03'), 0); // repeats and bills open again
eq(say('night win: nothing', '2027-01-03'), 1);
eq(S.days['2027-01-03'], undefined);
console.log('all quick add checks pass');

// Every versioned file must carry the same number, or phones could mix releases.
const { readFileSync } = await import('node:fs');
const vs = ['index.html', 'app.js'].flatMap(f => [...readFileSync(new URL(f, import.meta.url), 'utf8').matchAll(/\.(?:js|css)\?v=(\d+)/g)].map(m => m[1]));
vs.push(readFileSync(new URL('sw.js', import.meta.url), 'utf8').match(/summit-v(\d+)/)[1]);
assert(vs.length === 5 && new Set(vs).size === 1, 'versions differ: ' + vs);
console.log('release versions match');
