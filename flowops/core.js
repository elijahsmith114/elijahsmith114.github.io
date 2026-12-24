// FlowOps rules: merging, stock math, what to buy, job stages, invoices, CSV. No screen code here.
// Loaded by the page as window.Core and by the tests with require().
(function (root) {
'use strict';
const TABLES = ['settings', 'people', 'places', 'suppliers', 'items', 'levels', 'kits', 'services', 'customers', 'sites', 'visits',
  'jobs', 'needs', 'moves', 'pos', 'polines', 'receipts', 'invoices', 'payments', 'followups', 'duties', 'answers', 'dutylog', 'keep', 'prices', 'quotes', 'problems', 'bills', 'guides'];

/* ---------- records: every field carries the time it was last changed, so two people can edit one job ---------- */
function patch(rec, id, fields, ts) {
  const r = Object.assign({}, rec || { id }), t = Object.assign({}, r._t);
  for (const k in fields) {
    if (k === 'id' || k === '_t') continue;
    r[k] = fields[k]; t[k] = Math.max(ts, (t[k] || 0) + 1);
  }
  r.id = id; r._t = t; return r;
}
function merge(a, b) {
  if (!a) return b; if (!b) return a;
  const r = Object.assign({}, a), t = Object.assign({}, a._t), bt = b._t || {};
  for (const k in bt) {
    const newer = bt[k] > (t[k] || 0) || (bt[k] === t[k] && JSON.stringify(b[k]) > JSON.stringify(a[k]));
    if (newer) { r[k] = b[k]; t[k] = bt[k]; }
  }
  r._t = t; return r;
}
const alive = tbl => Object.values(tbl || {}).filter(r => !r._del);

/* ---------- dates ---------- */
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
function addMonths(s, n) {
  const d = parse(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return iso(d);
}
const daysBetween = (a, b) => Math.round((Date.UTC(...ymd(b)) - Date.UTC(...ymd(a))) / 864e5);
const ymd = s => { const [y, m, d] = s.split('-').map(Number); return [y, m - 1, d]; };
const CADENCE = { needed: 'When it comes up', daily: 'Every workday', weekly: 'Every week', biweekly: 'Every 2 weeks', monthly: 'Every month', quarterly: 'Every 3 months', yearly: 'Every year' };
function nextDue(from, cadence, today) {
  if (!CADENCE[cadence] || cadence === 'needed') return '';
  let n = 0, d = from;
  do {
    n++;
    if (cadence === 'daily') { d = addDays(d, 1); while ([0, 6].includes(parse(d).getDay())) d = addDays(d, 1); }
    else if (cadence === 'weekly') d = addDays(from, 7 * n);
    else if (cadence === 'biweekly') d = addDays(from, 14 * n);
    else d = addMonths(from, n * ({ monthly: 1, quarterly: 3, yearly: 12 })[cadence]);
  } while (d <= today && n < 2000);
  return d;
}

/* ---------- stock: nothing stores "how many". It is always the sum of what moved. ---------- */
const round = n => Math.round(n * 1000) / 1000;
function stock(db) {
  const q = {}, seen = {}, last = {};
  const add = (p, i, n) => { const k = p + '|' + i; q[k] = round((q[k] || 0) + n); };
  for (const m of alive(db.moves)) {
    if (!m.itemId) continue;
    if (m.from) add(m.from, m.itemId, -m.qty);
    if (m.to) add(m.to, m.itemId, m.qty);
    // Using a part does not prove what is on the shelf; counting, receiving and loading do.
    if (m.to && m.kind !== 'return') seen[m.to + '|' + m.itemId] = 1;
    if (m.kind === 'count') { const k = m.to + '|' + m.itemId; if (!last[k] || m.date > last[k]) last[k] = m.date; }
  }
  return { q, seen, last, at: (p, i) => q[p + '|' + i] || 0, known: (p, i) => !!seen[p + '|' + i] };
}
const levelId = (p, i) => p + '~' + i;
const shopOf = db => alive(db.places).find(p => p.type === 'shop');
function received(db) {
  const r = {};
  for (const x of alive(db.receipts)) { const l = r[x.lineId] = r[x.lineId] || { good: 0, bad: 0 }; l.good = round(l.good + (+x.qty || 0)); l.bad = round(l.bad + (+x.bad || 0)); }
  return r;
}
const isOpenPo = p => p && !p._del && p.status === 'sent';
// Shelf stock that is on its way: open order lines not tied to one job.
function onOrder(db, rec = received(db)) {
  const o = {};
  for (const l of alive(db.polines)) if (l.itemId && !l.needId && isOpenPo(db.pos[l.poId])) o[l.itemId] = round((o[l.itemId] || 0) + Math.max(0, l.qty - ((rec[l.id] || {}).good || 0)));
  return o;
}
// What one truck needs to get back to full. Parts nobody has counted there are left out.
function truckLoad(db, placeId, st = stock(db)) {
  const shop = shopOf(db), out = [];
  for (const l of alive(db.levels)) {
    if (l.placeId !== placeId || !(l.max > 0)) continue;
    const item = db.items[l.itemId]; if (!item || item._del || item.off) continue;
    if (!st.known(placeId, l.itemId)) continue;
    const have = st.at(placeId, l.itemId);
    if (have > l.min) continue;
    const need = round(l.max - Math.max(0, have));
    if (need > 0) out.push({ item, have, need, min: l.min, max: l.max, shop: shop ? st.at(shop.id, l.itemId) : 0 });
  }
  return out.sort((a, b) => a.item.name.localeCompare(b.item.name));
}
function roundOrder(n, item) {
  const m = +item.mult > 0 ? +item.mult : 1;
  return round(Math.ceil(round(Math.max(n, +item.minOrder || 0) / m)) * m);
}
// What to buy: shelf stock below its level (after refilling trucks), plus parts jobs are waiting for.
function buyList(db) {
  const st = stock(db), oo = onOrder(db), shop = shopOf(db), truckNeed = {}, out = [];
  for (const p of alive(db.places)) if (p.type === 'truck') for (const x of truckLoad(db, p.id, st)) truckNeed[x.item.id] = round((truckNeed[x.item.id] || 0) + x.need);
  if (shop) for (const item of alive(db.items)) {
    if (item.off) continue;
    const lvl = db.levels[levelId(shop.id, item.id)], known = st.known(shop.id, item.id);
    const L = lvl && !lvl._del && lvl.max > 0 ? lvl : null, trucks = truckNeed[item.id] || 0, coming = oo[item.id] || 0;
    const have = known ? Math.max(0, st.at(shop.id, item.id)) : 0, after = round(have + coming - trucks);
    let need = 0;
    if (L && known && after <= L.min) need = L.max - after; else if (after < 0) need = -after;
    if (need > 0) out.push({ key: 'i:' + item.id, item, supplierId: item.supplierId || '', qty: roundOrder(need, item), have, coming, trucks, min: L ? L.min : null, known, cost: item.cost || 0 });
  }
  for (const n of alive(db.needs)) {
    if (n.state !== 'order') continue;
    const job = db.jobs[n.jobId]; if (!job || job._del || ['cancelled', 'done'].includes(job.status)) continue;
    const item = n.itemId && db.items[n.itemId];
    out.push({ key: 'n:' + n.id, need: n, job, item: item || null, supplierId: (item && item.supplierId) || '', qty: n.qty, cost: item ? item.cost || 0 : 0 });
  }
  return out;
}
// Average used per day over the last 90 days (or since the first use, but at least 30 days).
function dailyUse(db, itemId, today) {
  let first = today, sum = 0; const start = addDays(today, -90);
  for (const m of alive(db.moves)) {
    if (m.itemId !== itemId || !['use', 'return'].includes(m.kind) || m.date > today) continue;
    if (m.date < first) first = m.date;
    if (m.date > start) sum += m.kind === 'use' ? m.qty : -m.qty;
  }
  return Math.max(0, sum) / Math.max(30, Math.min(90, daysBetween(first, today)));
}
function suggestLevels(db, item, today) {
  const d = dailyUse(db, item.id, today); if (!d) return null;
  const sup = db.suppliers[item.supplierId], lead = +item.lead || (sup && +sup.lead) || 3, min = Math.ceil(d * (lead + 7));
  return { perWeek: round(d * 7), lead, min, max: min + roundOrder(d * 14, { mult: item.mult }) };
}
function scorecard(db, supplierId, today) {
  const rec = alive(db.receipts), s = { orders: 0, onTime: 0, judged: 0, good: 0, bad: 0, lateDays: 0 };
  for (const p of alive(db.pos)) {
    if (p.supplierId !== supplierId || p.status === 'draft') continue;
    s.orders++;
    const got = rec.filter(r => r.poId === p.id); got.forEach(r => { s.good += +r.qty || 0; s.bad += +r.bad || 0; });
    if (!p.promised) continue;
    const last = p.status === 'sent' ? today : got.map(r => r.date).sort().pop(); if (!last) continue;
    if (p.status === 'sent' && today <= p.promised) continue;
    s.judged++; const late = daysBetween(p.promised, last); if (late <= 0) s.onTime++; else s.lateDays += late;
  }
  return s;
}

/* ---------- money (all amounts are whole cents) ---------- */
const lineTotal = l => Math.round((+l.qty || 0) * (+l.price || 0));
function invoiceTotals(db, inv, paidMap) {
  const sub = (inv.lines || []).reduce((s, l) => s + lineTotal(l), 0);
  const taxable = (inv.lines || []).filter(l => l.tax).reduce((s, l) => s + lineTotal(l), 0);
  const tax = Math.round(taxable * (+inv.taxRate || 0) / 100), total = sub + tax;
  const paid = paidMap ? paidMap[inv.id] || 0 : alive(db.payments).filter(p => p.invoiceId === inv.id).reduce((s, p) => s + p.amount, 0);
  return { sub, tax, total, paid, due: total - paid };
}
function paidByInvoice(db) { const m = {}; for (const p of alive(db.payments)) m[p.invoiceId] = (m[p.invoiceId] || 0) + p.amount; return m; }
const liveInvoice = (db, jobId) => alive(db.invoices).find(i => i.jobId === jobId && i.status !== 'void');
const sellPrice = i => Math.round((+i.cost || 0) * (1 + (+i.markup || 0) / 100));
const termDays = t => { const m = /net\s*(\d+)/i.exec(t || ''); return m ? +m[1] : 0; };
function jobParts(db, jobId) {
  const by = {};
  for (const m of alive(db.moves)) if (m.jobId === jobId && ['use', 'return'].includes(m.kind)) {
    const x = by[m.itemId] = by[m.itemId] || { item: db.items[m.itemId], itemId: m.itemId, qty: 0, cost: 0 }, s = m.kind === 'use' ? 1 : -1;
    x.qty = round(x.qty + s * m.qty); x.cost += s * Math.round(m.qty * (m.cost || 0));
  }
  return Object.values(by).filter(x => x.qty);
}

/* ---------- where each job is, and where work piles up ---------- */
const STAGES = { schedule: 'Needs a date', parts: 'Waiting on parts', booked: 'Scheduled', bill: 'Done, not billed', owed: 'Billed, not paid', paid: 'Paid', nocharge: 'No charge', cancelled: 'Cancelled' };
function jobStage(db, j, idx) {
  if (j.status === 'cancelled') return 'cancelled';
  if (j.status === 'done') {
    if (j.nocharge) return 'nocharge';
    const inv = idx ? idx.inv[j.id] : liveInvoice(db, j.id);
    if (!inv || inv.status === 'draft') return 'bill';
    return invoiceTotals(db, inv, idx && idx.paid).due > 0 ? 'owed' : 'paid';
  }
  const w = idx ? idx.wait[j.id] : alive(db.needs).some(n => n.jobId === j.id && ['order', 'ordered'].includes(n.state));
  return w ? 'parts' : j.date ? 'booked' : 'schedule';
}
function jobIndex(db) {
  const inv = {}, wait = {};
  for (const i of alive(db.invoices)) if (i.status !== 'void' && i.jobId) inv[i.jobId] = i;
  for (const n of alive(db.needs)) if (['order', 'ordered'].includes(n.state)) wait[n.jobId] = 1;
  return { inv, wait, paid: paidByInvoice(db) };
}
function flow(db, today) {
  const idx = jobIndex(db), S = {}; ['schedule', 'parts', 'bill', 'owed'].forEach(k => S[k] = { key: k, jobs: 0, days: 0, oldest: 0, money: 0 });
  for (const j of alive(db.jobs)) {
    const k = jobStage(db, j, idx), s = S[k]; if (!s) continue;
    const inv = idx.inv[j.id]; let since = j.called || today;
    if (k === 'bill') since = j.finished || since;
    if (k === 'owed') { since = inv.date || since; s.money += invoiceTotals(db, inv, idx.paid).due; }
    const d = Math.max(0, daysBetween(since, today)); s.jobs++; s.days += d; s.oldest = Math.max(s.oldest, d);
  }
  const list = Object.values(S), top = list.slice().sort((a, b) => b.days - a.days)[0];
  return { stages: list, clog: top.days > 0 ? top.key : '' };
}
// Other jobs that day that need the same shared gear (camera, jetter, locator).
function gearClash(db, job, date, serviceId, need) {
  const of = j => (j.gear || (db.services[j.serviceId] || {}).gear || '').toLowerCase(), gear = (need || '').toLowerCase() || of({ serviceId }); if (!gear || !date) return [];
  return alive(db.jobs).filter(j => j.id !== job && j.date === date && j.status === 'open' && of(j) === gear);
}
/* ---------- prices: every price has a date and a supplier, and gets old ---------- */
const STALE = 90; // days before a price is treated as old
const pricesFor = (db, itemId) => alive(db.prices).filter(p => p.itemId === itemId && p.cost > 0).sort((a, b) => b.date.localeCompare(a.date) || (b.made || 0) - (a.made || 0));
// Yearly change seen in this company's own supplier prices, for one kind of part. Needs 3 parts with prices 60+ days apart.
function seenRise(db, cat) {
  const by = {}, r = []; for (const p of alive(db.prices)) { const i = db.items[p.itemId]; if (i && !i._del && i.cat === cat && p.cost > 0) (by[p.itemId + '|' + p.supplierId] = by[p.itemId + '|' + p.supplierId] || []).push(p); }
  for (const k in by) { const l = by[k].sort((a, b) => a.date.localeCompare(b.date)), a = l[0], b = l[l.length - 1], d = daysBetween(a.date, b.date); if (d >= 60) r.push((Math.pow(b.cost / a.cost, 365 / d) - 1) * 100); }
  if (r.length < 3) return null; r.sort((a, b) => a - b); return Math.max(-20, Math.min(40, Math.round(r[Math.floor(r.length / 2)] * 10) / 10));
}
// What a part should cost today: the newest real price, moved up for its age if it is old.
function priceToday(db, item, today) {
  const p = pricesFor(db, item.id)[0], base = p ? p.cost : +item.cost || 0, date = p ? p.date : item.costDate || '', age = date ? Math.max(0, daysBetween(date, today)) : null;
  const seen = seenRise(db, item.cat), set = (db.settings.company || {}).inflate, rate = seen != null ? seen : +set || 0, stale = age == null || age > STALE;
  const cost = age != null && stale && rate ? Math.round(base * Math.pow(1 + rate / 100, age / 365)) : base;
  return { cost, base, date, age, stale, rate, seen: seen != null, supplierId: p ? p.supplierId : item.supplierId || '', guess: !p && !!item.guess };
}
// useList keeps the company's own price list: it is used exactly as written.
function quotePrice(db, item, useList, today) {
  const mk = 1 + (+item.markup || 0) / 100;
  if (useList) return item.list > 0 ? { price: (db.settings.company || {}).listIs === 'cost' ? Math.round(item.list * mk) : item.list, ok: true } : { price: 0, ok: false, why: 'not on your list' };
  const t = priceToday(db, item, today); return { price: Math.round(t.cost * mk), ok: !t.guess && t.cost > 0 && !(t.stale && !t.rate), why: !t.cost ? 'no price' : t.guess ? 'guessed cost' : t.stale ? (t.date ? 'price from ' + t.date : 'price has no date') : '' };
}
function quoteTotals(db, q, today, useList = q.useList) {
  const frozen = q.status !== 'draft' && useList === q.useList; let sub = 0, taxable = 0; const doubt = [];
  const lines = (q.lines || []).map(l => { const item = l.itemId && db.items[l.itemId]; let price = +l.price || 0; if (item && !frozen && !l.fixed) { const p = quotePrice(db, item, useList, today); price = p.price; if (!p.ok) doubt.push({ item, why: p.why }); } const o = { ...l, price }; sub += lineTotal(o); if (l.tax) taxable += lineTotal(o); return o; });
  const extra = Math.round(sub * (+q.extra || 0) / 100), tax = Math.round(taxable * (1 + (+q.extra || 0) / 100) * (+q.taxRate || 0) / 100); return { lines, sub, extra, tax, total: sub + extra + tax, doubt };
}

/* ---------- each customer's own invoice ---------- */
// A store or franchise uses its parent's invoice rules for anything it has not set itself.
function styleOf(db, id) {
  const o = { detail: '', boxes: '', sendBy: '', portal: '', billDays: '', terms: '', rules: '', title: '', needPo: false, showWork: '' }, seen = new Set(); let c = db.customers[id];
  while (c && !c._del && !seen.has(c.id)) { seen.add(c.id); for (const k in o) if ((o[k] === '' || o[k] === false) && c[k] != null && c[k] !== '' && c[k] !== false) o[k] = c[k]; c = db.customers[c.parentId]; }
  return o;
}
const TOKENS = { store: 'Store number', site: 'Site name', address: 'Address', manager: 'Store manager', po: 'PO number', job: 'Job number', called: 'Date called', done: 'Date finished', plumber: 'Plumber', hours: 'Hours', problem: 'Problem', work: 'Work done', approved: 'Approved by', invoice: 'Invoice number', total: 'Total' };
// Each line is "Label: {word}" or "Label: fixed text". Returns what each box holds and which are empty.
function fillBoxes(db, inv, text) {
  const j = db.jobs[inv.jobId] || {}, s = db.sites[inv.siteId] || {}, q = alive(db.quotes).find(x => x.jobId === inv.jobId && x.status === 'won') || {}, n = v => v == null ? '' : String(v);
  const v = { store: s.store, site: s.name, address: [s.address, s.city, s.state, s.zip].filter(Boolean).join(', '), manager: s.contact, po: inv.po, job: j.num, called: j.called, done: j.finished, plumber: (db.people[j.techId] || {}).name, hours: j.hours, problem: j.problem, work: j.work, approved: q.okBy, invoice: inv.num, total: '$' + (invoiceTotals(db, inv).total / 100).toFixed(2) };
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf(':'), label = i < 0 ? l : l.slice(0, i).trim(), raw = i < 0 ? '' : l.slice(i + 1).trim(), miss = []; let value = raw.replace(/\{(\w+)\}/g, (_, k) => { const x = n(v[k]); if (!x) miss.push(TOKENS[k] || k); return x; }).trim(); const own = (inv.boxes || {})[label]; if (own) { value = own; miss.length = 0; } return { label, value, miss: miss.length > 0 || !value }; });
}
// The day an invoice has to be out of the door.
const billBy = (db, j) => { const d = styleOf(db, j.customerId).billDays, own = (db.settings.company || {}).billDays; return addDays(j.finished || j.date || j.called, d !== '' ? +d : own != null && own !== '' ? +own : 1); };

/* ---------- money in plain words ---------- */
function jobMade(db, j, inv) { const parts = jobParts(db, j.id).reduce((s, p) => s + p.cost, 0) + alive(db.polines).filter(l => l.jobId === j.id && !l.itemId && db.pos[l.poId] && !db.pos[l.poId]._del).reduce((s, l) => s + Math.round((received(db)[l.id] || { good: 0 }).good * (l.cost || 0)), 0), labor = Math.round((+j.hours || 0) * (+(db.settings.company || {}).wage || 0)), billed = inv ? invoiceTotals(db, inv).sub : 0; return { billed, parts, labor, made: billed - parts - labor }; }
function standing(db, today, days = 14) {
  const co = db.settings.company || {}, end = addDays(today, days), paid = paidByInvoice(db), o = { cash: null, asOf: co.cashDate || '', owed: 0, late: 0, soon: 0, bills: 0, billsSoon: 0, billsLate: 0 };
  if (co.cash != null && co.cash !== '') { // the bank balance typed in, moved by what was recorded after it
    o.cash = +co.cash; const at = +co.cashAt || 0; for (const p of alive(db.payments)) if ((p.made || 0) > at) o.cash += p.amount; for (const b of alive(db.bills)) if (b.paid && (b.paidAt || 0) > at) o.cash -= b.amount;
  }
  for (const i of alive(db.invoices)) { if (i.status !== 'sent') continue; const d = invoiceTotals(db, i, paid).due; if (d <= 0) continue; o.owed += d; if (i.due && i.due < today) o.late += d; else if (i.due <= end) o.soon += d; }
  for (const b of alive(db.bills)) { if (b.paid) continue; o.bills += b.amount; if (b.due <= end) o.billsSoon += b.amount; if (b.due < today) o.billsLate += b.amount; }
  o.after = o.cash == null ? null : o.cash - o.billsSoon; o.withDue = o.after == null ? null : o.after + o.soon; return o;
}
function monthMoney(db, ym) {
  const o = { billed: 0, collected: 0, parts: 0, labor: 0, jobs: 0 }; for (const i of alive(db.invoices)) if (i.status === 'sent' && i.date.slice(0, 7) === ym) { o.billed += invoiceTotals(db, i).sub; const j = db.jobs[i.jobId]; if (j) { const m = jobMade(db, j, i); o.parts += m.parts; o.labor += m.labor; o.jobs++; } }
  for (const p of alive(db.payments)) if (p.date.slice(0, 7) === ym) o.collected += p.amount; o.left = o.billed - o.parts - o.labor; return o;
}

/* ---------- phone assessment ---------- */
const SKILLS = { 1: 'Simple', 2: 'Medium', 3: 'Skilled' };
// Turns the answers into the skill, hours, gear and parts to plan for.
function assess(db, a) {
  const p = db.problems[a.problemId], o = { skill: 3, hours: 2, gear: '', parts: [], emergency: !!(a.sewage || a.flooding), notes: [] }; if (!p || p._del) { o.notes.push('Problem not known, so plan for a skilled plumber.'); return o; }
  o.skill = +p.skill || 3; o.hours = +p.hours || 1; o.gear = p.gear || ''; const parts = {}; const add = l => (l || []).forEach(([i, n]) => parts[i] = Math.max(parts[i] || 0, n)); add(p.parts);
  (p.qs || []).forEach(q => { const v = (a.answers || {})[q.id], c = (q.opts || []).find(x => x.t === v); if (!c) return; if (c.skill) o.skill = Math.max(o.skill, c.skill); o.hours += c.hours || 0; if (c.gear) o.gear = c.gear; add(c.parts); });
  const real = typicalHours(db, a.problemId); if (real) { o.hours = real.hours; o.notes.push(`Your last ${real.n} jobs like this took about ${real.hours} hours.`); }
  // A second-hand story is not a diagnosis. Drains are the exception: anyone can clear one.
  if (a.heard && a.heard !== 'site' && !a.checked && !p.anyone) { o.skill = 3; o.notes.push('Nobody has talked to the site yet, so treat the problem as unknown.'); }
  o.parts = Object.entries(parts).filter(([i]) => db.items[i] && !db.items[i]._del).map(([itemId, qty]) => ({ itemId, qty })); return o;
}
function typicalHours(db, problemId) { const h = alive(db.jobs).filter(j => problemId && j.problemId === problemId && j.status === 'done' && +j.hours > 0).sort((a, b) => String(b.finished).localeCompare(a.finished)).slice(0, 10).map(j => +j.hours).sort((a, b) => a - b); return h.length < 3 ? null : { n: h.length, hours: Math.round(h[Math.floor(h.length / 2)] * 4) / 4 }; }

/* ---------- who can go ---------- */
// Straight-line distance times a road allowance. Good for ranking, not a traffic report.
const spot = r => r && isFinite(parseFloat(r.lat)) && isFinite(parseFloat(r.lng)) ? { lat: +r.lat, lng: +r.lng } : null;
function miles(a, b) { const R = Math.PI / 180, h = Math.sin((b.lat - a.lat) * R / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin((b.lng - a.lng) * R / 2) ** 2; return 2 * 3959 * Math.asin(Math.sqrt(h)) * 1.3; }
const driveMin = (a, b, other) => a && b ? Math.round(5 + miles(a, b) / 35 * 60) : other;
const siteSpot = (db, j) => j ? spot(db.sites[j.siteId]) : null;
const hoursOf = j => +j.hrs || 2;
const jobSkill = (db, j) => +j.skill || +(db.services[j.serviceId] || {}).skill || 3;
const isEmergency = j => !!(j.sewage || j.flooding);
// Works in minutes since midnight. nowMin and nowMs are passed in so the rule can be tested.
function crew(db, today, nowMin, nowMs, drive) {
  return alive(db.people).filter(p => p.role !== 'office' && p.outOn !== today).map(p => {
    const mine = alive(db.jobs).filter(j => j.techId === p.id && j.status === 'open'), cur = mine.find(j => j.started), left = cur ? hoursOf(cur) * 60 - (nowMs - cur.started) / 6e4 : 0;
    const queue = mine.filter(j => !j.started && j.date === today).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
    return { p, skill: +p.skill || 1, cur, over: cur && left < 0, left: Math.max(0, Math.round(left)), free: Math.round(nowMin + (cur ? Math.max(15, left) : 0)), queue, drive, spot: siteSpot(db, cur) || (p.locAt > nowMs - 36e5 ? spot(p) : null) };
  });
}
function slot(db, c, job, first) { // earliest arrival that does not break a promised time
  const need = hoursOf(job) * 60, to = siteSpot(db, job); let t = c.free, at = c.spot, prev = c.spot; const arrive = () => t + driveMin(at, to, c.drive);
  if (!first) for (const q of c.queue) { const qs = siteSpot(db, q), due = q.time ? +q.time.slice(0, 2) * 60 + +q.time.slice(3) : 0; if (due && arrive() + need + driveMin(to, qs, c.drive) <= due) break; t = Math.max(t + driveMin(at, qs, c.drive), due) + hoursOf(q) * 60; prev = at = qs; }
  return { at: arrive(), miles: at && to ? miles(at, to) : null };
}
function whoCanGo(db, job, today, nowMin, nowMs) {
  const drive = +(db.settings.company || {}).drive || 30, C2 = crew(db, today, nowMin, nowMs, drive).filter(c => !(c.cur && c.cur.id === job.id)), skill = jobSkill(db, job), em = isEmergency(job);
  C2.forEach(c => c.queue = c.queue.filter(q => q.id !== job.id));
  const rows = C2.map(c => ({ ...c, able: c.skill >= skill, ...slot(db, c, job, em) })), can = rows.filter(r => r.able && !r.p.optional);
  // Soonest first. Within 15 minutes, send the lower skill so the skilled plumber stays free.
  const best = can.slice().sort((a, b) => Math.abs(a.at - b.at) > 15 ? a.at - b.at : a.skill - b.skill || a.at - b.at)[0] || null; let pull = null;
  // Plumbers finish the job they are on, unless there is sewage or major water elsewhere and nobody is free.
  if (em && can.length && can.every(r => r.cur)) pull = can.filter(r => !isEmergency(r.cur)).sort((a, b) => a.skill - b.skill || b.left - a.left)[0] || null;
  if (pull) { const a = pull.spot, b = siteSpot(db, job); pull = { ...pull, at: nowMin + driveMin(a, b, drive), miles: a && b ? miles(a, b) : null }; }
  return { rows: rows.sort((a, b) => (b.able - a.able) || a.at - b.at), best, pull, optional: rows.filter(r => r.p.optional && r.able), skill, emergency: em };
}
// What one plumber should do next: emergencies, then promises coming due, then the closest.
function nextJobs(db, personId, today, nowMin, nowMs, here) {
  const p = db.people[personId], drive = +(db.settings.company || {}).drive || 30; if (!p) return []; const from = here || (p.locAt > nowMs - 36e5 ? spot(p) : null);
  return alive(db.jobs).filter(j => j.status === 'open' && !j.started && (!j.date || j.date <= today) && (j.techId === personId || (!j.techId && (+p.skill || 1) >= jobSkill(db, j) && !(j.heard && j.heard !== 'site' && !j.checked && !isEmergency(j))))).map(j => {
    const s = siteSpot(db, j), mins = driveMin(from, s, drive), due = j.time ? +j.time.slice(0, 2) * 60 + +j.time.slice(3) : null; return { j, mins, miles: from && s ? miles(from, s) : null, rank: isEmergency(j) ? 0 : due != null && due - mins - nowMin <= 30 ? 1 : due != null ? 3 : 2 };
  }).filter(x => x.j.techId || x.rank < 3).sort((a, b) => a.rank - b.rank || (a.miles == null) - (b.miles == null) || a.mins - b.mins || (b.j.techId ? 1 : 0) - (a.j.techId ? 1 : 0));
}
// People who need checking on: how long since the last look, from when they started.
function checkIns(db, nowMs) { return alive(db.people).filter(p => p.checkin).map(p => { const j = alive(db.jobs).find(x => x.techId === p.id && x.status === 'open' && x.started), last = j ? Math.max(j.started, +p.lookedAt || 0) : 0; return { p, j, mins: j ? Math.round((nowMs - last) / 6e4) : 0, due: !!j && nowMs - last >= (+p.every || 60) * 6e4 }; }); }
const todoOf = (db, j) => [...String(j.orders || '').split('\n').map(x => x.trim()).filter(Boolean), ...((db.problems[j.problemId] || {}).todo || [])];
// How often the job turned out to be what we were told on the phone.
function toldRight(db, customerId) { const j = alive(db.jobs).filter(x => x.status === 'done' && x.told && (!customerId || x.customerId === customerId)); return { n: j.length, wrong: j.filter(x => x.told !== 'yes').length }; }

/* ---------- what the company still has to fill in ---------- */
// First = needed before the app can be trusted day to day. Each row says which blanks are left on it.
function details(db) {
  const co = db.settings.company || {}, ok = co.confirmed || {}, no = v => v == null || v === '', st = stock(db), by = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
  const rows = (t, f, blanks) => alive(db[t]).filter(f || (() => true)).sort(by).map(r => ({ id: r.id, name: r.name, blanks: blanks.filter(([, test]) => test(r)).map(b => b[0]) }));
  const field = (k, n) => [n, r => no(r[k])], G = [];
  const add = (id, name, why, first, act, list, o = {}) => G.push({ id, name, why, first, act, list, ...o });
  add('company', 'Company', 'Goes on every quote and invoice', true, 'company', [{ id: 'company', name: co.name || 'Company', blanks: [['name', 'name'], ['address', 'address'], ['phone', 'phone'], ['email', 'email'], ['licence', 'licence number'], ['rate', 'hourly rate'], ['taxRate', 'sales tax rate'], ['wage', 'cost of a plumber per hour']].filter(([k]) => no(co[k])).map(x => x[1]) }]);
  add('people', 'People', 'The board uses skill, phone and truck to send the right person', true, 'person', alive(db.people).sort(by).map(p => ({ id: p.id, name: p.name, blanks: p.role === 'office' ? [] : [['phone', 'phone'], ['skill', 'skill'], ...(p.optional ? [] : [['placeId', 'truck']])].filter(([k]) => no(p[k])).map(x => x[1]) })));
  add('customers', 'Customers', 'Who they are, how to reach them, when they pay', true, 'customer', rows('customers', null, [['phone', c => no(c.phone) && no(c.district)], ['email for invoices', c => no(c.email) && styleOf(db, c.id).sendBy !== 'portal'], ['payment terms', c => no(styleOf(db, c.id).terms)], ['a job site', c => !alive(db.sites).some(s => s.customerId === c.id) && !alive(db.customers).some(x => x.parentId === c.id)]]), { csv: 'customers' });
  add('sites', 'Job sites', 'Stores and addresses, with the manager to call', true, 'site', alive(db.sites).map(s => ({ s, c: db.customers[s.customerId] })).filter(x => x.c && !x.c._del).map(({ s, c }) => ({ id: s.id, name: c.name + ': ' + s.name, blanks: [['address', 'address'], ...(c.type === 'Residential' ? [] : [['contact', 'store manager'], ['phone', 'direct number']])].filter(([k]) => no(s[k])).map(x => x[1]) })).sort(by), { csv: 'sites' });
  add('styles', 'Invoice styles', 'So their form fills itself in', false, 'style', rows('customers', c => c.type !== 'Residential', [['how to send it', c => no(styleOf(db, c.id).sendBy)], ['days to send it', c => no(styleOf(db, c.id).billDays)], ['boxes on their form', c => no(styleOf(db, c.id).boxes)]]), { fixed: true });
  add('suppliers', 'Suppliers', 'Who to call, our account and their terms', true, 'supplier', rows('suppliers', null, [field('phone', 'phone'), field('account', 'account number'), field('terms', 'payment terms'), field('lead', 'days to deliver')]), { csv: 'suppliers' });
  add('parts', 'Parts and real costs', 'Quotes are only as good as these', true, 'item', rows('items', i => !i.off, [['real cost', i => !!i.guess || !(i.cost > 0)], ['supplier', i => no(i.supplierId)]]), { csv: 'items' });
  add('stock', 'First count', 'One count of the shop and each truck', true, 'count', rows('places', null, [['a first count', p => !Object.keys(st.seen).some(k => k.startsWith(p.id + '|'))], ['how many to keep', p => !alive(db.levels).some(l => l.placeId === p.id && l.max > 0)]]), { csv: 'counts', fixed: true });
  add('services', 'Services and prices', 'Usual hours, and a flat price if there is one', false, 'service', rows('services', s => !s.off, [field('hours', 'usual hours')]));
  add('jobs', 'Open jobs', 'Bring over everything not finished yet', true, 'job', alive(db.jobs).filter(j => j.status === 'open').map(j => ({ id: j.id, name: 'Job ' + j.num + ': ' + ((db.customers[j.customerId] || {}).name || ''), blanks: [['siteId', 'site'], ['problem', 'the problem']].filter(([k]) => no(j[k])).map(x => x[1]) })), { ask: true });
  add('unpaid', 'Unpaid invoices', 'So nobody forgets to collect the old ones', true, 'oldinv', alive(db.invoices).filter(i => i.status === 'sent' && invoiceTotals(db, i).due > 0).map(i => ({ id: i.id, name: 'Invoice ' + i.num + ': ' + ((db.customers[i.customerId] || {}).name || ''), blanks: no(i.due) ? ['due date'] : [] })), { ask: true });
  add('bills', 'Bills and payroll', 'What goes out and when, including loans and rent', true, 'bill', alive(db.bills).filter(b => !b.paid).sort((a, b) => String(a.due).localeCompare(b.due)).map(b => ({ id: b.id, name: b.name, blanks: [] })), { ask: true });
  add('visits', 'Repeat visits', 'Backflow tests and lift station service', false, 'visit', alive(db.visits).map(v => ({ id: v.id, name: ((db.customers[v.customerId] || {}).name || '') + ': ' + ((db.services[v.serviceId] || {}).name || ''), blanks: no(v.next) ? ['next date'] : [] })), { ask: true });
  add('keep', 'Licences, insurance and accounts', 'When they expire and where the papers are', true, 'keep', alive(db.keep).sort(by).map(k => ({ id: k.id, name: k.name, blanks: [...(k.kind === 'renewal' && no(k.due) ? ['expiry date'] : []), ...(no(k.where) ? ['where it is kept'] : []), ...(no(k.who) ? ['whose name'] : [])] })));
  G.forEach(g => { g.open = g.list.filter(r => r.blanks.length).length; g.confirmed = !!ok[g.id]; g.done = g.open === 0 && (g.ask ? g.confirmed : g.list.length > 0); }); return G;
}
const nextNum = (tbl, start) => Object.values(tbl || {}).reduce((m, r) => Math.max(m, (+r.num || 0) + 1), start);
function duplicateNums(db) {
  const out = [];
  for (const t of ['jobs', 'pos', 'invoices']) { const seen = {}; for (const r of alive(db[t]).sort((a, b) => (a.made || 0) - (b.made || 0))) { if (!r.num) continue; if (seen[r.num]) out.push({ t, r }); else seen[r.num] = 1; } }
  return out;
}

/* ---------- handing the office over ---------- */
const LEVELS = ['Not started', 'Written down', 'Watched it done', 'Did it with help', 'Runs it alone'];
function readiness(db) {
  const d = alive(db.duties).filter(x => !x.skip); let got = 0, all = 0;
  d.forEach(x => { const w = +x.risk || 1; all += w * 4; got += w * Math.min(4, +x.level || 0); });
  return { pct: all ? Math.floor(got / all * 100) : 0, total: d.length, alone: d.filter(x => +x.level === 4).length, exposed: d.filter(x => +x.risk === 3 && !(+x.level >= 1)) };
}

/* ---------- CSV ---------- */
function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false; text = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"' && f === '') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}
function toCsv(rows) {
  return rows.map(r => r.map(v => {
    if (v == null) v = '';
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) v = "'" + v; // keeps Excel from running it as a formula
    v = String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(',')).join('\r\n');
}
const num = s => { const n = parseFloat(String(s).replace(/[$,%\s]/g, '')); return isFinite(n) ? n : NaN; };
// Column names cover this app's own exports, the old FlowOps, and the Excel workbook tabs.
const N = x => String(x).toLowerCase().replace(/[^a-z0-9]/g, '');
const IMPORTS = {
  customers: { label: 'Customers', key: 'name', cols: { name: ['name', 'customer', 'customer name'], type: ['type', 'customer type'], phone: ['phone'], email: ['email'], billTo: ['billing address', 'bill to'], terms: ['billing terms', 'payment terms', 'terms'], rules: ['billing rules'], notes: ['notes'] }, need: ['name'] },
  sites: { label: 'Job sites', key: 'name', cols: { customer: ['customer', 'customer name'], name: ['site name', 'site', 'location'], address: ['address'], city: ['city'], state: ['state'], zip: ['zip'], access: ['access notes'], gate: ['gate code'], contact: ['primary contact', 'contact', 'contact name'], phone: ['phone'] }, need: ['customer', 'name'] },
  suppliers: { label: 'Suppliers', key: 'name', cols: { name: ['supplier name', 'name', 'supplier'], contact: ['contact name', 'contact'], phone: ['phone'], email: ['email'], account: ['account #', 'account number', 'account'], terms: ['payment terms', 'terms'], lead: ['quoted lead time (days)', 'lead time (days)', 'lead days'], minOrder: ['min order ($)', 'minimum order'], notes: ['notes'] }, need: ['name'], nums: ['lead'], money: ['minOrder'] },
  items: { label: 'Parts', key: 'sku', cols: { sku: ['sku', 'part number', 'part #'], name: ['description', 'name', 'item description'], cat: ['category'], uom: ['uom', 'unit'], supplier: ['supplier name', 'supplier'], cost: ['unit cost', 'cost'], markup: ['markup %', 'markup'], lead: ['lead time (days)', 'lead days'], mult: ['order multiple', 'pack size'], minOrder: ['min order qty', 'minimum order'], bin: ['bin / shelf', 'bin'], notes: ['notes'] }, need: ['sku', 'name'], nums: ['markup', 'lead', 'mult', 'minOrder'], money: ['cost'] },
  prices: { label: 'Supplier prices', key: '', cols: { supplier: ['supplier', 'supplier name', 'vendor'], sku: ['sku', 'part number', 'part #', 'item #', 'item number'], cost: ['price', 'unit price', 'net price', 'unit cost', 'cost'], date: ['date', 'price date', 'invoice date'] }, need: ['sku', 'cost'], money: ['cost'] },
  list: { label: 'Our own price list', key: '', cols: { sku: ['sku', 'part number', 'part #', 'item'], name: ['description', 'name', 'material'], list: ['list price', 'our price', 'price', 'unit price', 'cost'] }, need: ['list'], money: ['list'] },
  counts: { label: 'Stock counts', key: '', cols: { place: ['location', 'place', 'truck'], sku: ['sku'], qty: ['qty on hand', 'quantity', 'qty', 'count'], min: ['min', 'min qty'], max: ['max', 'max qty'] }, need: ['place', 'sku', 'qty'], nums: ['qty', 'min', 'max'] },
};
function readImport(kind, text, db) {
  const def = IMPORTS[kind], rows = parseCsv(text); let head = -1, map = {};
  for (let i = 0; i < Math.min(rows.length, 12) && head < 0; i++) { // the workbook puts titles above its headings
    const m = {}, h = rows[i].map(N);
    for (const f in def.cols) for (const a of def.cols[f]) { const at = h.indexOf(N(a)); if (at >= 0 && m[f] == null) m[f] = at; }
    if (def.need.every(f => m[f] != null)) { head = i; map = m; }
  }
  if (head < 0) return { error: 'No heading row found. The file needs columns named: ' + def.need.map(f => def.cols[f][0]).join(', ') + '.' };
  const low = s => String(s || '').trim().toLowerCase(), good = [], bad = [], seen = {};
  const find = (t, f, v) => alive(db[t]).find(r => low(r[f]) === low(v));
  rows.slice(head + 1).forEach((r, i) => {
    const o = {}, why = [];
    for (const f in map) if (r[map[f]] !== undefined && r[map[f]] !== '') o[f] = r[map[f]].replace(/^'(?=[=+\-@])/, '');
    def.need.forEach(f => { if (!o[f]) why.push(def.cols[f][0] + ' is blank'); });
    (def.nums || []).concat(def.money || []).forEach(f => { if (o[f] == null) return; const raw = o[f], n = num(raw); if (isNaN(n) || n < 0) why.push('"' + raw + '" is not a usable number for ' + def.cols[f][0]); else o[f] = (def.money || []).includes(f) ? Math.round(n * 100) : f === 'markup' && n > 0 && n <= 1 && !/%/.test(raw) ? n * 100 : n; });
    if (kind === 'sites' && o.customer) { const c = find('customers', 'name', o.customer); if (c) { o.customerId = c.id; } else why.push('no customer called "' + o.customer + '"'); delete o.customer; }
    if (kind === 'items' && o.supplier) { const s = find('suppliers', 'name', o.supplier); if (s) o.supplierId = s.id; else why.push('no supplier called "' + o.supplier + '" (import suppliers first)'); delete o.supplier; }
    if (kind === 'counts') {
      const p = o.place && find('places', 'name', o.place), it = o.sku && find('items', 'sku', o.sku);
      if (o.place && !p) why.push('no truck or shelf called "' + o.place + '"'); if (o.sku && !it) why.push('no part with SKU "' + o.sku + '"');
      if (p) o.placeId = p.id; if (it) o.itemId = it.id;
    }
    if (kind === 'prices' || kind === 'list') {
      const it = (o.sku && (find('items', 'sku', o.sku) || find('items', 'vendorSku', o.sku))) || (o.name && find('items', 'name', o.name)); if (it) o.itemId = it.id; else if (kind === 'list' && o.name) o.fresh = true; else why.push('no part with number "' + (o.sku || '') + '"');
      if (o.supplier) { const s = find('suppliers', 'name', o.supplier); if (s) o.supplierId = s.id; else why.push('no supplier called "' + o.supplier + '"'); }
      if (o.date) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(o.date), d = m ? (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + pad(m[1]) + '-' + pad(m[2]) : o.date; if (/^\d{4}-\d{2}-\d{2}$/.test(d) && iso(parse(d)) === d) o.date = d; else why.push('"' + o.date + '" is not a date'); }
    }
    const k = kind === 'prices' || kind === 'list' ? (o.itemId || low(o.name)) + '|' + (o.supplierId || '') + '|' + (o.date || '') : kind === 'counts' ? o.placeId + '|' + o.itemId : (o.customerId || '') + '|' + low(o[def.key]);
    if (!why.length && seen[k]) why.push('same as row ' + seen[k]);
    if (why.length) { bad.push({ row: head + 2 + i, why: why.join('; '), text: r.filter(Boolean).slice(0, 3).join(', ') }); return; }
    seen[k] = head + 2 + i;
    if (!['counts', 'prices', 'list'].includes(kind)) { const ex = alive(db[kind]).find(x => low(x[def.key]) === low(o[def.key]) && (kind !== 'sites' || x.customerId === o.customerId)); if (ex) o._id = ex.id; }
    good.push(o);
  });
  return { good, bad };
}

const Core = { TABLES, details, styleOf, TOKENS, fillBoxes, billBy, jobMade, standing, monthMoney, STALE, pricesFor, seenRise, priceToday, quotePrice, quoteTotals, SKILLS, assess, typicalHours, crew, whoCanGo, nextJobs, checkIns, todoOf, miles, spot, jobSkill, isEmergency, toldRight, patch, merge, alive, iso, parse, addDays, addMonths, daysBetween, CADENCE, nextDue, round, stock, levelId, shopOf, received, onOrder, truckLoad, buyList, roundOrder, dailyUse, suggestLevels, scorecard, lineTotal, invoiceTotals, paidByInvoice, liveInvoice, sellPrice, termDays, jobParts, STAGES, jobStage, jobIndex, flow, nextNum, gearClash, duplicateNums, LEVELS, readiness, parseCsv, toCsv, IMPORTS, readImport };
if (typeof module !== 'undefined' && module.exports) module.exports = Core; else root.Core = Core;
})(typeof self !== 'undefined' ? self : this);
