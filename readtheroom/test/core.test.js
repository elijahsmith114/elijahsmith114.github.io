// Run with: node --test readtheroom/test/core.test.js
const test = require('node:test'), assert = require('node:assert/strict'), C = require('../core.js');
const T = '2027-03-10'; // a Wednesday
const mk = () => { const db = {}; C.TABLES.forEach(t => db[t] = {}); db.settings.house = { id: 'house', hours: { 0: [12, 22], 3: [12, 22], 4: [12, 26], 5: [12, 26.5], 6: [12, 26.5] }, zones: [{ id: 'up', cap: 60 }], buyPct: 28, laborPct: 32, cushion: 1000 }; return db; };
const day = (db, id, f) => db.days[id] = { id, ...f };
const fill = (db, f, n = 10) => { for (let i = 1; i <= n * 7; i++) { const d = C.addDays(T, -i); if (C.isOpen(db, d)) day(db, d, f(d)); } };
const near = (a, b, e = .01) => assert.ok(Math.abs(a - b) < e, a + ' is not ' + b);

test('a night after midnight still belongs to the day before', () => { assert.equal(C.bizDate(new Date(2027, 2, 13, 2, 15)), '2027-03-12'); assert.equal(C.bizHour(new Date(2027, 2, 13, 2, 15)), 26); assert.equal(C.bizDate(new Date(2027, 2, 13, 5, 0)), '2027-03-13'); });
test('weeks start on Monday, also across the clock change', () => { assert.equal(C.monday('2027-03-14'), '2027-03-08'); assert.equal(C.addDays('2027-03-13', 2), '2027-03-15'); assert.equal(C.daysBetween('2027-03-01', '2027-04-01'), 31); });
test('forecast uses the same weekday, leans on recent weeks and needs three', () => {
  const db = mk(); day(db, '2027-03-03', { bar: 1000 }); day(db, '2027-02-24', { bar: 1000 }); assert.equal(C.forecast(db, T).ok, false);
  day(db, '2027-02-17', { bar: 400 }); day(db, '2027-03-09', { bar: 9e6 }); const f = C.forecast(db, T); assert.ok(f.ok && f.value > 800 && f.value < 1000);
});
test('bills on the 31st land on the last day of short months', () => { const db = mk(); db.bills.a = { id: 'a', amount: 10, every: 'month', next: '2027-01-31' }; assert.deepEqual(C.billsBetween(db, '2027-02-01', '2027-04-30').map(b => b.date), ['2027-02-28', '2027-03-31', '2027-04-30']); db.bills.a.every = 'once'; assert.equal(C.billsBetween(db, '2027-02-01', '2027-04-30').length, 0); });
test('a week adds up and leaves out what was not entered', () => {
  const db = mk(); day(db, '2027-03-03', { bar: 600, food: 400, g_day: 10, g_eve: 30, buys: 250, labor: 300 }); db.bills.r = { id: 'r', amount: 5200 / 12, every: 'month', next: '2027-01-01' };
  const w = C.week(db, '2027-03-01'); assert.deepEqual([w.sales, w.guests, w.spend, w.prime], [1000, 40, 25, 55]); near(w.profit, 1000 - 550 - 100); day(db, '2027-03-04', { bar: 1000 }); assert.equal(C.week(db, '2027-02-22').prime, null);
});
test('cash plan: says what is missing, then counts money in and out', () => {
  const db = mk(); assert.equal(C.cashPlan(db, T).why, 'cash'); db.cash.a = { id: 'a', date: T, amount: 5000 }; assert.equal(C.cashPlan(db, T).why, 'sales');
  fill(db, () => ({ bar: 1000, g_eve: 40 })); let p = C.cashPlan(db, T); assert.ok(p.ok); near(p.weeks[1].sales, 5000); near(p.weeks[1].out, 3000); assert.equal(p.short, null); // rates fall back to the house settings
  db.bills.r = { id: 'r', amount: 9000, every: 'month', next: '2027-03-15' }; p = C.cashPlan(db, T); assert.ok(p.short); assert.equal(p.spare, p.low.end - 1000);
  assert.equal(p.weeks[0].sales > 0, true); near(p.weeks[0].sales, 5000);
});
test('cash plan does not count today twice once it is closed', () => { const db = mk(); fill(db, () => ({ bar: 1000 })); db.cash.a = { id: 'a', date: T, amount: 5000 }; day(db, T, { bar: 1000 }); near(C.cashPlan(db, T).weeks[0].sales, 4000); });
test('an event is judged against normal nights only', () => {
  const db = mk(); fill(db, () => ({ bar: 1000, g_late: 40 })); const e = db.events.e = { id: 'e', name: 'Soul night', date: '2027-03-05' }; db.events.x = { id: 'x', name: 'Big one', date: '2027-02-26' }; day(db, '2027-02-26', { bar: 9000 });
  day(db, '2027-03-05', { bar: 2000, door: 300, g_late: 90 }); db.evcosts.e = { id: 'e', talent: 500 }; const r = C.eventResult(db, e); assert.equal(r.base, 1000); assert.equal(r.extra, 1000); near(r.net, 720 + 300 - 500); assert.equal(r.guests, 50);
  assert.equal(C.seriesScore(db, T).find(s => s.name === 'Soul night').call, 'again');
});
test('quiet slots are found against the same part of other days', () => { const db = mk(); fill(db, d => ({ bar: 1000, g_day: C.dow(d) === 3 ? 5 : 50, g_eve: 30, g_late: C.dow(d) > 3 ? 40 : 0 })); const w = C.weakSlots(db, T)[0]; assert.deepEqual([w.wd, w.part], [3, 'day']); assert.ok(!C.slots(db, T).some(s => s.wd === 1 || (s.wd === 3 && s.part === 'late' && s.hrs > 1))); });
test('checklists fall due when they should', () => {
  const db = mk(), l = (f) => ({ id: 'l', items: [{ id: 'a' }, { id: 'b' }], ...f }); assert.equal(C.isDue(db, l({ every: 'day' }), '2027-03-08'), false); assert.equal(C.isDue(db, l({ every: 'day' }), T), true);
  assert.equal(C.isDue(db, l({ every: 'week', on: 3 }), '2027-03-09'), false); assert.equal(C.isDue(db, l({ every: 'week', on: 3 }), '2027-03-14'), true); assert.equal(C.isDue(db, l({ every: 'month', on: 31 }), '2027-02-28'), true);
  assert.equal(C.isDue(db, l({ every: 'event', kind: 'night' }), T), false); db.events.e = { id: 'e', date: T, kind: 'night' }; assert.equal(C.isDue(db, l({ every: 'event', kind: 'night' }), T), true);
  const w = l({ every: 'week', on: 3 }); db.ticks[C.tickId(w, T, 'a')] = { done: true }; assert.deepEqual(C.progress(db, w, '2027-03-12'), { done: 1, of: 2, all: false }); assert.equal(C.progress(db, w, '2027-03-17').done, 0);
});
test('a target counts as hit only after enough weeks in a row', () => { const db = mk(); fill(db, () => ({ bar: 1000 })); const k = { id: 'k', metric: 'sales', target: 5000, weeks: 4 }; assert.equal(C.kpiState(db, k, T).hit, true); delete db.days['2027-02-18']; db.days['2027-02-19'].bar = 1; const s = C.kpiState(db, k, T); assert.equal(s.hit, false); assert.equal(s.run, 2); });
test('a stage is ready when targets are held and duties are really covered', () => {
  const db = mk(); fill(db, () => ({ bar: 1000 })); db.people = { o: { id: 'o', role: 'owner' }, g: { id: 'g', role: 'gm' }, l: { id: 'l', role: 'lead' } }; const s = db.stages.s = { id: 's' }; db.kpis.k = { id: 'k', stage: 's', metric: 'sales', target: 4000, weeks: 2 }; db.duties.d = { id: 'd', stage: 's', who: 'o', hours: 3 };
  assert.equal(C.stageState(db, s, T).ready, false); assert.equal(C.ownerHours(db), 3); db.guides.x = { id: 'x' }; Object.assign(db.duties.d, { who: 'g', cover: 'l', guide: 'x' }); assert.equal(C.stageState(db, s, T).ready, true); assert.equal(C.ownerHours(db), 0); assert.equal(C.stageState(db, { id: 'empty' }, T).ready, false);
});
test('ideas that fill the quiet slot come first, and no means no', () => { const db = mk(); fill(db, d => ({ bar: 1000, g_day: C.dow(d) === 3 ? 5 : 50, g_eve: 30 })); const all = [{ id: 'a', name: 'A', parts: ['late'], effort: 1 }, { id: 'b', name: 'B', parts: ['day'], days: [3], effort: 1 }]; assert.equal(C.rankIdeas(db, all, T)[0].id, 'b'); db.ideas.b = { state: 'no' }; assert.equal(C.rankIdeas(db, all, T).length, 1); });
test('reading a sales export', () => {
  const rows = C.csv('Date,"Bar sales",Food,Record sales,Late guests,Labor\n1/2/2027,"$1,200.50",300,45,20,400\n1/2/2027,100,,,,\nTotal,9,9,9,9,9'), m = C.guessCols(rows[0]), r = C.readDays(rows.slice(1), m); assert.deepEqual([m.bar, m.food, m.records, m.g_late, m.labor], [1, 2, 3, 4, 5]); assert.deepEqual(r.days['2027-01-02'], { bar: 1300.5, food: 300, records: 45, g_late: 20, labor: 400 }); assert.deepEqual(r.bad, [4]);
  assert.equal(C.readDate('2/30/2027'), null); assert.equal(C.readDate('20270305'), '2027-03-05'); assert.equal(C.readDate('Mar 5, 2027'), '2027-03-05');
});
test('merging: the newest change to each field wins either way round', () => { const a = C.patch(null, 'x', { p: 1, q: 1 }, 10), b = C.patch(a, 'x', { p: 2 }, 20), c = C.patch(a, 'x', { q: 3 }, 15), m = C.merge(b, c); assert.deepEqual([m.p, m.q], [2, 3]); assert.deepEqual(C.merge(c, b), m); });
