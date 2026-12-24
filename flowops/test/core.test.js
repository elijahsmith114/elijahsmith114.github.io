// Run with: node --test flowops/test
const test = require('node:test'), assert = require('node:assert/strict'), C = require('../core.js'), K = require('../content.js');
const T = '2026-03-10', blank = () => { const d = {}; C.TABLES.forEach(t => d[t] = {}); return d; };
let n = 0; const put = (db, t, o) => { const id = o.id || 'r' + ++n; db[t][id] = C.patch(db[t][id], id, o, 1); return id; };
function shop() { const db = blank(); put(db, 'places', { id: 's', name: 'Shop', type: 'shop' }); put(db, 'places', { id: 't', name: 'Truck', type: 'truck' }); put(db, 'suppliers', { id: 'v', name: 'V', lead: 3 }); put(db, 'items', { id: 'i', sku: 'I', name: 'Elbow', cost: 200, markup: 50, mult: 10, supplierId: 'v' }); return db; }
const count = (db, p, q) => put(db, 'moves', { kind: 'count', to: p, itemId: 'i', qty: q, date: T }), level = (db, p, min, max) => put(db, 'levels', { id: C.levelId(p, 'i'), placeId: p, itemId: 'i', min, max });

test('two people editing different fields of one job both keep their change', () => {
  const base = C.patch(null, 'j', { date: '', work: '' }, 10), a = C.patch(base, 'j', { date: T }, 20), b = C.patch(base, 'j', { work: 'Fixed' }, 21), m = C.merge(a, b);
  assert.equal(m.date, T); assert.equal(m.work, 'Fixed'); assert.deepEqual(C.merge(b, a)._t, m._t);
});
test('stock is the sum of moves, and using a part does not count as counting it', () => {
  const db = shop(); put(db, 'moves', { kind: 'use', from: 't', itemId: 'i', qty: 3, date: T }); let s = C.stock(db);
  assert.equal(s.at('t', 'i'), -3); assert.equal(s.known('t', 'i'), false); count(db, 't', 10); s = C.stock(db); assert.equal(s.at('t', 'i'), 7); assert.equal(s.known('t', 'i'), true);
});
test('uncounted places never create a shopping list', () => { const db = shop(); level(db, 't', 5, 20); level(db, 's', 5, 20); assert.deepEqual(C.truckLoad(db, 't'), []); assert.deepEqual(C.buyList(db), []); });
test('buying covers the shop level after trucks are filled, rounded to pack size', () => {
  const db = shop(); level(db, 't', 5, 20); level(db, 's', 10, 40); count(db, 't', 4); count(db, 's', 22);
  assert.equal(C.truckLoad(db, 't')[0].need, 16); assert.equal(C.buyList(db)[0].qty, 40); // 22 - 16 = 6 left, fill to 40 = 34, packs of 10 = 40
  put(db, 'pos', { id: 'p', status: 'sent' }); put(db, 'polines', { id: 'l', poId: 'p', itemId: 'i', qty: 40 }); assert.deepEqual(C.buyList(db), []);
  put(db, 'receipts', { lineId: 'l', poId: 'p', qty: 30, bad: 10 }); assert.equal(C.onOrder(db).i, 10);
});
test('parts for a job go on the list until ordered, and hold the job', () => {
  const db = shop(); put(db, 'jobs', { id: 'j', status: 'open', date: T, called: T }); put(db, 'needs', { id: 'n', jobId: 'j', desc: 'Pump', qty: 1, state: 'order' });
  assert.equal(C.buyList(db).length, 1); assert.equal(C.jobStage(db, db.jobs.j), 'parts'); put(db, 'needs', { id: 'n', state: 'in' }); assert.equal(C.jobStage(db, db.jobs.j), 'booked'); assert.equal(C.buyList(db).length, 0);
});
test('a job moves through billing to paid', () => {
  const db = shop(); put(db, 'jobs', { id: 'j', status: 'done', finished: '2026-03-01', called: T }); const st = () => C.jobStage(db, db.jobs.j); assert.equal(st(), 'bill');
  put(db, 'invoices', { id: 'b', jobId: 'j', status: 'draft', taxRate: 7, lines: [{ qty: 2.5, price: 11000 }, { qty: 3, price: 333, tax: true }] }); assert.equal(st(), 'bill');
  const x = C.invoiceTotals(db, db.invoices.b); assert.deepEqual([x.sub, x.tax, x.total], [28499, 70, 28569]); put(db, 'invoices', { id: 'b', status: 'sent' }); assert.equal(st(), 'owed');
  put(db, 'payments', { invoiceId: 'b', amount: 28569 }); assert.equal(st(), 'paid');
});
test('voided invoice puts the job back to billing', () => { const db = shop(); put(db, 'jobs', { id: 'j', status: 'done' }); put(db, 'invoices', { id: 'b', jobId: 'j', status: 'void', lines: [] }); assert.equal(C.jobStage(db, db.jobs.j), 'bill'); });
test('the clog is where jobs have waited longest in total', () => { const db = shop(); put(db, 'jobs', { status: 'open', called: '2026-03-08' }); put(db, 'jobs', { status: 'done', called: T, finished: '2026-03-01' }); const f = C.flow(db, T); assert.equal(f.clog, 'bill'); assert.equal(f.stages.find(s => s.key === 'bill').days, 9); });
test('reminders keep their rhythm', () => { assert.equal(C.nextDue('2026-01-31', 'monthly', '2026-02-10'), '2026-02-28'); assert.equal(C.nextDue('2026-01-31', 'monthly', '2026-03-01'), '2026-03-31'); assert.equal(C.nextDue('2026-03-06', 'daily', '2026-03-06'), '2026-03-09'); assert.equal(C.nextDue('2026-03-02', 'weekly', T), '2026-03-16'); });
test('same shared gear on the same day is flagged', () => { const db = shop(); put(db, 'services', { id: 'x', gear: 'Camera' }); put(db, 'jobs', { id: 'a', status: 'open', date: T, serviceId: 'x' }); assert.equal(C.gearClash(db, 'b', T, 'x').length, 1); assert.equal(C.gearClash(db, 'a', T, 'x').length, 0); });
test('CSV reads the workbook layout, converts money and explains bad rows', () => {
  const db = shop(), r = C.readImport('items', 'Item Master,,,\nOne row per SKU,,,\nSKU,Description,Unit Cost,Markup %\nA-1,"Valve, 3/4""",$14.25,0.35\nA-2,Tee,abc,10\nA-1,Again,1,1\n', db);
  assert.equal(r.good.length, 1); assert.deepEqual([r.good[0].name, r.good[0].cost, r.good[0].markup], ['Valve, 3/4"', 1425, 35]); assert.deepEqual(r.bad.map(b => b.row), [5, 6]); assert.ok(C.readImport('items', 'a,b\n1,2', db).error);
});
test('CSV export cannot run as a spreadsheet formula', () => assert.equal(C.toCsv([['=1+1', 'a"b', -5]]), `'=1+1,"a""b",-5`));
test('usage suggests sensible levels', () => { const db = shop(); put(db, 'moves', { kind: 'use', from: 't', itemId: 'i', qty: 90, date: '2026-01-15' }); const s = C.suggestLevels(db, db.items.i, T); assert.ok(s.min >= 16 && s.min <= 18); assert.ok(s.max > s.min); });
test('starter content holds together', () => { const ids = new Set(K.ITEMS.map(i => i.id)); assert.equal(ids.size, K.ITEMS.length); assert.ok(K.KITS.every(k => k.lines.every(l => ids.has(l.itemId)))); assert.equal(new Set(K.DUTIES.map(d => d.id)).size, K.DUTIES.length); assert.equal(K.SERVICES.length, 31); });

/* ---------- dispatch, assessment, prices ---------- */
function gang() { const db = blank(); put(db, 'people', { id: 'hi', name: 'Hi', role: 'plumber', skill: 3 }); put(db, 'people', { id: 'mid', name: 'Mid', role: 'plumber', skill: 2 }); put(db, 'people', { id: 'lo', name: 'Lo', role: 'plumber', skill: 1 }); put(db, 'people', { id: 'opt', name: 'Opt', role: 'plumber', skill: 3, optional: true }); return db; }
const NOW = 600, MS = 1e12, go = (db, j) => C.whoCanGo(db, db.jobs[j], T, NOW, MS), busy = (db, id, tech, o = {}) => put(db, 'jobs', { id, status: 'open', techId: tech, date: T, started: MS - 36e5, hrs: 3, ...o });
test('lowest skill that can do it goes, unknown goes to the skilled one, optional is never assigned', () => {
  const db = gang(); put(db, 'jobs', { id: 'd', status: 'open', skill: 1, hrs: 1 }); put(db, 'jobs', { id: 'u', status: 'open', hrs: 1 }); assert.equal(go(db, 'd').best.p.id, 'lo'); assert.equal(go(db, 'u').best.p.id, 'hi'); assert.equal(go(db, 'u').optional[0].p.id, 'opt');
});
test('nobody is pulled off a job for ordinary work, or while someone is free', () => {
  const db = gang(); ['hi', 'mid', 'lo'].forEach(x => busy(db, 'c' + x, x)); put(db, 'jobs', { id: 'n', status: 'open', skill: 1, hrs: 1 }); assert.equal(go(db, 'n').pull, null); assert.equal(go(db, 'n').best.at, 600 + 120 + 30);
  put(db, 'jobs', { id: 'e', status: 'open', skill: 1, sewage: true, hrs: 1 }); const p = go(db, 'e').pull; assert.equal(p.p.id, 'lo'); assert.equal(p.at, 630);
  put(db, 'jobs', { id: 'clo', status: 'done' }); assert.equal(go(db, 'e').pull, null); assert.equal(go(db, 'e').best.p.id, 'lo');
});
test('someone already on an emergency is not pulled', () => { const db = gang(); busy(db, 'a', 'hi', { flooding: true }); busy(db, 'b', 'mid', { sewage: true }); busy(db, 'c', 'lo'); put(db, 'jobs', { id: 'e', status: 'open', skill: 2, flooding: true, hrs: 1 }); assert.equal(go(db, 'e').pull, null); });
test('a promised time later today is respected', () => { const db = gang(); put(db, 'jobs', { id: 'q', status: 'open', techId: 'hi', date: T, time: '11:00', hrs: 2 }); put(db, 'jobs', { id: 'u', status: 'open', hrs: 2 }); assert.equal(go(db, 'u').best.at, 660 + 120 + 30); });
test('assessment plans from answers, and does not trust a second-hand story', () => {
  const db = shop(); K.ITEMS.forEach(i => put(db, 'items', i)); K.PROBLEMS.forEach(p => put(db, 'problems', p));
  let a = C.assess(db, { problemId: 'q-toilet', heard: 'site', answers: { a1: 'Leaks at the floor' } }); assert.deepEqual([a.skill, a.hours, a.parts.length], [1, 1.5, 3]); a = C.assess(db, { problemId: 'q-toilet', heard: 'district', answers: {} }); assert.equal(a.skill, 3); a = C.assess(db, { problemId: 'q-toilet', heard: 'district', checked: true, answers: {} }); assert.equal(a.skill, 1);
  assert.equal(C.assess(db, { problemId: 'q-drain', heard: 'corporate', sewage: true }).skill, 1); assert.equal(C.assess(db, {}).skill, 3);
  assert.ok(K.PROBLEMS.every(p => [p, ...p.qs.flatMap(q => q.opts)].every(o => (o.parts || []).every(([i]) => db.items[i]))));
});
test('real job hours replace the guess once there are three', () => { const db = blank(); put(db, 'problems', { id: 'x', name: 'X', skill: 1, hours: 1 }); [2, 3, 4].forEach(h => put(db, 'jobs', { status: 'done', problemId: 'x', hours: h, finished: T })); assert.equal(C.assess(db, { problemId: 'x' }).hours, 3); });
test('old prices are moved up for their age, fresh ones are not, and the own list is used as written', () => {
  const db = shop(); put(db, 'settings', { id: 'company', inflate: 10 }); put(db, 'prices', { itemId: 'i', supplierId: 'v', cost: 1000, date: '2025-03-10' }); let p = C.priceToday(db, db.items.i, T); assert.equal(p.cost, 1100); assert.equal(p.stale, true);
  put(db, 'items', { id: 'i', list: 900 }); assert.equal(C.quotePrice(db, db.items.i, false, T).price, 1650); assert.equal(C.quotePrice(db, db.items.i, true, T).price, 900); put(db, 'settings', { id: 'company', listIs: 'cost' }); assert.equal(C.quotePrice(db, db.items.i, true, T).price, 1350);
  put(db, 'prices', { itemId: 'i', supplierId: 'v', cost: 1200, date: '2026-03-01' }); p = C.priceToday(db, db.items.i, T); assert.deepEqual([p.cost, p.stale], [1200, false]);
});
test('price rises are learned from three or more parts of a kind', () => { const db = blank(); for (const i of ['a', 'b', 'c']) { put(db, 'items', { id: i, cat: 'Cu' }); put(db, 'prices', { itemId: i, supplierId: 'v', cost: 100, date: '2025-03-10' }); put(db, 'prices', { itemId: i, supplierId: 'v', cost: 108, date: '2026-03-10' }); } assert.equal(C.seenRise(db, 'Cu'), 8); assert.equal(C.seenRise(db, 'x'), null); });
test('a sent quote keeps its prices when costs change later', () => { const db = shop(), q = { status: 'draft', taxRate: 0, extra: 10, lines: [{ itemId: 'i', qty: 2, tax: true }] }; assert.equal(C.quoteTotals(db, q, T).total, 660); const s = { ...q, status: 'sent', lines: C.quoteTotals(db, q, T).lines }; put(db, 'items', { id: 'i', cost: 900 }); assert.equal(C.quoteTotals(db, s, T).total, 660); });
test('supplier price files match on part number and read US dates', () => { const db = shop(); const r = C.readImport('prices', 'Item #,Unit Price,Date\nI,$3.10,2/1/2026\nZZ,1,\nI,1,2026-13-40', db); assert.equal(r.good.length, 1); assert.deepEqual([r.good[0].cost, r.good[0].date, r.good[0].itemId], [310, '2026-02-01', 'i']); assert.equal(r.bad.length, 2); });

test('closest job first, after emergencies and promises, and never work above the skill', () => {
  const db = gang(), site = (id, lat) => put(db, 'sites', { id, lat, lng: -83.8 }), at = { lat: 34, lng: -83.8 }; site('near', 34.02); site('far', 34.4); site('hard', 34.01);
  put(db, 'jobs', { id: 'f', siteId: 'far', status: 'open', date: T, skill: 1 }); put(db, 'jobs', { id: 'n', siteId: 'near', status: 'open', date: T, skill: 1 }); put(db, 'jobs', { id: 'h', siteId: 'hard', status: 'open', date: T, skill: 3 }); const run = () => C.nextJobs(db, 'lo', T, NOW, MS, at).map(x => x.j.id);
  assert.deepEqual(run(), ['n', 'f']); put(db, 'jobs', { id: 'f', sewage: true }); assert.deepEqual(run(), ['f', 'n']);
});
test('the board sends the nearest of two equal plumbers', () => { const db = gang(); put(db, 'people', { id: 'lo2', role: 'plumber', skill: 1, lat: 34, lng: -83.8, locAt: MS }); put(db, 'people', { id: 'lo', lat: 34.15, lng: -83.8, locAt: MS }); put(db, 'sites', { id: 's', lat: 34.01, lng: -83.8 }); put(db, 'jobs', { id: 'j', siteId: 's', status: 'open', skill: 1, hrs: 1 }); const g = go(db, 'j'); assert.equal(g.best.p.id, 'lo2'); assert.ok(g.best.miles < 2); });
test('check-ins come due from the start of the job or the last look', () => { const db = gang(); put(db, 'people', { id: 'lo', checkin: true, every: 60 }); assert.equal(C.checkIns(db, MS)[0].due, false); busy(db, 'a', 'lo'); assert.equal(C.checkIns(db, MS)[0].due, true); put(db, 'people', { id: 'lo', lookedAt: MS - 6e4 }); assert.equal(C.checkIns(db, MS)[0].due, false); });

test('a store follows its parent invoice style, and boxes fill from the job', () => {
  const db = blank(); put(db, 'customers', { id: 'p', boxes: 'Vendor: 77\nStore: {store}\nApproved: {approved}', billDays: 2, needPo: true, detail: 'two' }); put(db, 'customers', { id: 'c', parentId: 'p', detail: 'one' }); put(db, 'sites', { id: 's', store: '12' }); put(db, 'jobs', { id: 'j', customerId: 'c', finished: T, status: 'done' });
  const y = C.styleOf(db, 'c'); assert.deepEqual([y.detail, y.billDays, y.needPo], ['one', 2, true]); assert.equal(C.billBy(db, db.jobs.j), '2026-03-12');
  const inv = { jobId: 'j', siteId: 's', lines: [] }; assert.deepEqual(C.fillBoxes(db, inv, y.boxes).map(b => [b.value, b.miss]), [['77', false], ['12', false], ['', true]]); assert.equal(C.fillBoxes(db, { ...inv, boxes: { Approved: 'Kim' } }, y.boxes)[2].miss, false);
  put(db, 'customers', { id: 'p', parentId: 'c' }); assert.ok(C.styleOf(db, 'c'));
});
test('where we stand counts only what is due soon and moves with payments', () => {
  const db = blank(); put(db, 'settings', { id: 'company', cash: 10000, cashAt: 5 }); put(db, 'bills', { due: '2026-03-15', amount: 6000 }); put(db, 'bills', { due: '2026-06-01', amount: 9000 }); put(db, 'invoices', { id: 'b', status: 'sent', due: '2026-03-20', lines: [{ qty: 1, price: 5000 }] });
  let s = C.standing(db, T); assert.deepEqual([s.cash, s.after, s.withDue, s.bills], [10000, 4000, 9000, 15000]); put(db, 'payments', { invoiceId: 'b', amount: 2000, date: T, made: 9 }); s = C.standing(db, T); assert.deepEqual([s.cash, s.owed, s.withDue], [12000, 3000, 9000]);
});

test('company details lists what is blank and what needs a yes', () => {
  const db = blank(); put(db, 'settings', { id: 'company', name: 'X' }); put(db, 'customers', { id: 'c', name: 'Chain', type: 'Commercial', terms: 'Net 30', email: 'a@b.c', district: 'Kim' }); const g = k => C.details(db).find(x => x.id === k);
  assert.ok(g('company').list[0].blanks.includes('sales tax rate')); assert.deepEqual(g('customers').list[0].blanks, ['a job site']); put(db, 'sites', { customerId: 'c', name: 'Store', address: '1', contact: 'Lee', phone: '5' }); assert.equal(g('customers').done, true); assert.equal(g('sites').done, true);
  assert.equal(g('bills').done, false); put(db, 'settings', { id: 'company', taxRate: 0, confirmed: { bills: true } }); assert.equal(g('bills').done, true); assert.ok(!g('company').list[0].blanks.includes('sales tax rate'));
});

/* ---------- paper ---------- */
const S = require('../scan.js');
test('a supplier invoice gives the bill and matched prices', () => {
  const db = blank(); K.ITEMS.forEach(i => put(db, 'items', i)); put(db, 'suppliers', { id: 'v', name: 'Valley Supply House' });
  const r = S.read('bill', `VALLEY SUPPLY HOUSE\nInvoice No: 88213\nInvoice Date: 11/03/2026\nTerms Net 30\n10 CU-PIPE-050 Copper pipe 1/2" $4.10 $41.00\n5 Copper 90 elbow 3/4" 2.35 11.75\nSubtotal 52.75\nTax 3.69\nTotal $56.44`, db, C);
  assert.deepEqual([r.supplierId, r.num, r.date, r.due, r.amount], ['v', '88213', '2026-11-03', '2026-12-03', 5644]); assert.deepEqual(r.lines.map(l => [l.itemId, l.qty, l.price]), [['i-cu-pipe-050', 10, 410], ['i-cu-el90-075', 5, 235]]);
});
test('sizes are not mixed up and odd lines stay unmatched', () => { const n = l => (S.matchItem(K.ITEMS, l) || {}).id; assert.equal(n('COPPER 90 ELL 1-1/2" 7.25'), 'i-cu-el90-150'); assert.equal(n('Copper tee 1/2"'), 'i-cu-tee-050'); assert.equal(n('Copper tee 5"'), undefined); assert.equal(n('Office chair 49.99'), undefined); });
test('dates and money survive common misreads', () => { assert.deepEqual(S.dates('Due Dec 5, 2026 or 13/45/2026 or 1/2/26'), ['2026-12-05', '2026-01-02']); assert.deepEqual(S.amounts('$1,234.56 S12.50 1.234.56'), [123456, 1250, 123456]); });
test('a contact card and a work order fill in', () => { const db = blank(); put(db, 'customers', { id: 'c', name: 'Lakeside Market' }); const r = S.read('order', 'Lakeside Market #12\nWork Order # LM-4410\n200 Lake Drive\nAthens, GA 30601\nManager: Lee Park\n(555) 010-2233\nFloor drain backing up', db, C); assert.deepEqual([r.customerId, r.po, r.address, r.city, r.zip, r.contact, r.phone], ['c', 'LM-4410', '200 Lake Drive', 'Athens', '30601', 'Lee Park', '(555) 010-2233']); });

test('a plumber who is out is never picked', () => { const db = blank(); put(db, 'people', { id: 'a', name: 'A', role: 'plumber', skill: 3, outOn: '2026-03-02' }); put(db, 'people', { id: 'b', name: 'B', role: 'plumber', skill: 3 }); put(db, 'jobs', { id: 'j', status: 'open', skill: 3, hrs: 1 }); const go = d => C.whoCanGo(db, db.jobs.j, d, 600, Date.now()).rows.map(x => x.p.id).sort().join(); assert.equal(go('2026-03-02'), 'b'); assert.equal(go('2026-03-03'), 'a,b'); });
test('every guide is complete and points at real jobs', () => { const ids = new Set([...K.PROBLEMS, ...K.SERVICES].map(x => x.id)); for (const g of K.GUIDES) { assert.ok(g.steps.length >= 4 && g.watch.length, g.id); if (g.kind !== 'fix') { assert.ok(g.before.length && g.tools.length && g.parts.length, g.id); assert.ok(g.for.some(x => ids.has(x)), g.id); } } });
