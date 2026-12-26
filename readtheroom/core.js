// The sums behind the app. No screen code in here, so every number can be tested (test/core.test.js).
(function (root, make) { const c = make(); if (typeof module === 'object' && module.exports) module.exports = c; else root.Core = c; })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const TABLES = ['settings', 'people', 'days', 'counts', 'bills', 'cash', 'events', 'evcosts', 'inquiries', 'lists', 'ticks', 'guides', 'photos', 'records', 'items', 'menu', 'ideas', 'voices', 'posts', 'dates', 'kpis', 'kpivals', 'stages', 'duties', 'shifts', 'rates', 'log'];

/* ---------- records that merge between phones ---------- */
function patch(rec, id, fields, ts) {
  const r = Object.assign({}, rec, { id }), t = Object.assign({}, rec && rec._t);
  for (const k in fields) { if (k === 'id' || k === '_t') continue; const v = fields[k] === undefined ? null : fields[k]; if (rec && JSON.stringify(rec[k]) === JSON.stringify(v) && t[k]) continue; r[k] = v; t[k] = Math.max(ts, (t[k] || 0) + (ts > 1 ? 1 : 0)); }
  r._t = t; return r;
}
// The newest change to each field wins. Must stay the same as merge() in readtheroom-sync/worker.js.
function merge(a, b) {
  if (!a) return b; if (!b) return a;
  const r = Object.assign({}, a), t = Object.assign({}, a._t), bt = b._t || {};
  for (const k in bt) {
    const newer = bt[k] > (t[k] || 0) || (bt[k] === t[k] && JSON.stringify(b[k]) > JSON.stringify(a[k]));
    if (newer) { r[k] = b[k]; t[k] = bt[k]; }
  }
  r._t = t; return r;
}
const alive = t => Object.values(t || {}).filter(r => r && !r._del);

/* ---------- dates ---------- */
const p2 = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const dow = s => parse(s).getDay();
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const monday = s => addDays(s, -((dow(s) + 6) % 7));
const monthEnd = s => { const d = parse(s); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
// A Friday night that ends at 2:30 AM is still Friday. The day turns over at 5 AM.
const bizDate = now => iso(new Date(now.getTime() - 5 * 36e5));
const bizHour = now => { const h = now.getHours(); return h < 5 ? h + 24 : h; };
const num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[$,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const has = v => v !== null && v !== undefined && v !== '';
const sum = (a, f) => a.reduce((t, x) => t + num(f ? f(x) : x), 0);
const mean = a => a.length ? sum(a) / a.length : 0;

/* ---------- the house ---------- */
const STREAMS = [['bar', 'Bar'], ['food', 'Food'], ['coffee', 'Coffee'], ['records', 'Records'], ['door', 'Tickets and door'], ['hire', 'Private events']];
const PARTS = [['day', 'Daytime', 0, 17], ['eve', 'Evening', 17, 21], ['late', 'Late night', 21, 30]];
const partName = k => (PARTS.find(p => p[0] === k) || [])[1] || k;
const house = db => (db.settings && db.settings.house) || {};
const hoursOn = (db, date) => { const h = (house(db).hours || {})[dow(date)]; return h && h.length === 2 ? h : null; };
const isOpen = (db, date) => !!hoursOn(db, date);
const partOpen = (db, wd, part) => { const h = (house(db).hours || {})[wd], p = PARTS.find(x => x[0] === part); return !!h && h[0] < p[3] && h[1] > p[2]; };
const capacity = db => sum(house(db).zones || [], z => z.cap);

/* ---------- each day's close ---------- */
const dayTotal = d => sum(STREAMS, s => d[s[0]]);
const guestsOf = d => sum(PARTS, p => d['g_' + p[0]]);
const closed = db => alive(db.days).filter(d => dayTotal(d) > 0 || guestsOf(d) > 0);
const eventsOn = (db, date) => alive(db.events).filter(e => e.date === date && e.status !== 'cancelled');

// The last 8 of the same weekday. Newer ones count for more. Fewer than 3 is not enough to say anything.
function forecast(db, date, get) {
  get = get || dayTotal;
  const wd = dow(date), rows = closed(db).filter(d => d.id < date && dow(d.id) === wd && daysBetween(d.id, date) <= 120).sort((a, b) => b.id < a.id ? -1 : 1).slice(0, 8);
  if (rows.length < 3) return { ok: false, n: rows.length, value: 0, low: 0, high: 0 };
  let w = 0, t = 0; const vals = rows.map(get); vals.forEach((v, i) => { const k = Math.pow(.85, i); w += k; t += v * k; });
  const value = t / w, spread = Math.sqrt(mean(vals.map(v => (v - value) * (v - value))));
  return { ok: true, n: rows.length, value, low: Math.max(0, value - spread), high: value + spread };
}

/* ---------- weeks ---------- */
function rates(db, today) { // share of sales spent on buying and on staff, over the last 8 weeks
  const from = addDays(today, -56), d = closed(db).filter(x => x.id >= from && x.id <= today);
  const calc = (f, fallback) => { const k = d.filter(x => has(x[f])), s = sum(k, dayTotal); return k.length >= 10 && s ? { rate: sum(k, x => x[f]) / s, real: true } : { rate: fallback / 100, real: false }; };
  return { buy: calc('buys', num(house(db).buyPct) || 28), labor: calc('labor', num(house(db).laborPct) || 32) };
}
function billsBetween(db, from, to) { // every date each bill falls due, inclusive
  const out = [];
  for (const b of alive(db.bills)) {
    if (!b.next || b.stopped) continue; const amt = num(b.amount), day = parse(b.next).getDate(); let d = b.next, i = 0;
    while (d <= to && i < 500) {
      if (d >= from) out.push({ bill: b, date: d, amount: amt }); i++;
      if (b.every === 'week') d = addDays(b.next, 7 * i); else if (b.every === '2weeks') d = addDays(b.next, 14 * i);
      else if (b.every === 'month' || b.every === 'quarter' || b.every === 'year') { const s = parse(b.next), m = new Date(s.getFullYear(), s.getMonth() + i * ({ month: 1, quarter: 3, year: 12 })[b.every], 1, 12); m.setDate(Math.min(day, new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate())); d = iso(m); }
      else break;
    }
  }
  return out.sort((a, b) => a.date < b.date ? -1 : 1);
}
const PER_WEEK = { week: 1, '2weeks': .5, month: 12 / 52, quarter: 4 / 52, year: 1 / 52 };
const weeklyBills = db => sum(alive(db.bills).filter(b => !b.stopped), b => num(b.amount) * (PER_WEEK[b.every] || 0));
function week(db, mon) {
  const end = addDays(mon, 6), d = closed(db).filter(x => x.id >= mon && x.id <= end), sales = sum(d, dayTotal), guests = sum(d, guestsOf);
  const buys = sum(d, x => x.buys), labor = sum(d, x => x.labor), hasBuys = d.some(x => has(x.buys)), hasLabor = d.some(x => has(x.labor));
  let open = 0; for (let i = 0; i < 7; i++) if (isOpen(db, addDays(mon, i))) open++;
  const w = { mon, end, days: d.length, open, sales, guests, buys, labor, spend: guests ? sales / guests : null, buyPct: sales && hasBuys ? buys / sales * 100 : null, laborPct: sales && hasLabor ? labor / sales * 100 : null };
  w.prime = w.buyPct != null && w.laborPct != null ? w.buyPct + w.laborPct : null;
  w.profit = w.prime != null ? sales - buys - labor - weeklyBills(db) : null;
  STREAMS.forEach(s => w[s[0]] = sum(d, x => x[s[0]])); PARTS.forEach(p => w['g_' + p[0]] = sum(d, x => x['g_' + p[0]]));
  return w;
}
const weeks = (db, today, n) => { const m = monday(today), o = []; for (let i = n; i >= 1; i--) o.push(week(db, addDays(m, -7 * i))); return o; }; // finished weeks only

/* ---------- cash for the next 13 weeks ---------- */
function cashPlan(db, today) {
  const pts = alive(db.cash).filter(c => c.date <= today && has(c.amount)).sort((a, b) => a.date !== b.date ? (a.date < b.date ? 1 : -1) : num(b.at) - num(a.at)), start = pts[0]; if (!start) return { ok: false, why: 'cash' };
  const rt = rates(db, today), out = []; let bal = num(start.amount), known = 0, blind = 0;
  const hire = alive(db.inquiries).filter(q => q.stage === 'booked' && num(q.value) > num(q.paid));
  const evc = alive(db.events).filter(e => e.status !== 'cancelled' && e.date >= today);
  for (let i = 0; i < 13; i++) {
    const from = i ? addDays(monday(today), 7 * i) : today, to = addDays(monday(today), 7 * i + 6); let sales = 0;
    for (let d = from; d <= to; d = addDays(d, 1)) { if (!isOpen(db, d) || (db.days[d] && !db.days[d]._del && dayTotal(db.days[d]) > 0 && start.date >= d)) continue; const f = forecast(db, d < addDays(today, 1) ? d : sameWeekday(today, d), x => dayTotal(x) - num(x.hire)); if (f.ok) { sales += f.value; known++; } else blind++; }
    const booked = sum(hire.filter(q => q.date >= from && q.date <= to), q => num(q.value) - num(q.paid)), bills = billsBetween(db, from, to), billsSum = sum(bills, b => b.amount), ev = sum(evc.filter(e => e.date >= from && e.date <= to), e => costOf(db, e));
    const buys = sales * rt.buy.rate, labor = sales * rt.labor.rate, inn = sales + booked, outt = buys + labor + billsSum + ev; bal += inn - outt;
    out.push({ from, to, in: inn, out: outt, sales, booked, buys, labor, bills, billsSum, events: ev, end: bal });
  }
  const low = out.reduce((a, b) => b.end < a.end ? b : a), cushion = num(house(db).cushion);
  return { ok: known > 0, why: known ? '' : 'sales', partial: blind > 0, start, weeks: out, low, cushion, spare: Math.min(low.end, num(start.amount)) - cushion, short: out.find(w => w.end < cushion) || null, rates: rt };
}
const sameWeekday = (today, d) => { let k = daysBetween(today, d) % 7; return addDays(today, k || 7); };

/* ---------- events ---------- */
const COSTS = [['talent', 'DJ or talent'], ['promo', 'Promotion'], ['staff', 'Extra staff'], ['other', 'Other']];
const costOf = (db, e) => { const c = db.evcosts && db.evcosts[e.id]; return c && !c._del ? sum(COSTS, x => c[x[0]]) : 0; };
// What the night made beyond a normal one: the same weekday, in the 10 weeks before, with nothing on.
function eventResult(db, e) {
  const d = db.days[e.date]; if (!d || d._del || !dayTotal(d)) return { ok: false, why: 'close' };
  const plain = closed(db).filter(x => x.id < e.date && daysBetween(x.id, e.date) <= 70 && dow(x.id) === dow(e.date) && !eventsOn(db, x.id).length);
  if (plain.length < 2) return { ok: false, why: 'base' };
  const goods = x => dayTotal(x) - num(x.door), base = mean(plain.map(goods)), doorBase = mean(plain.map(x => num(x.door))), rt = rates(db, e.date), extra = goods(d) - base, cost = costOf(db, e), shared = eventsOn(db, e.date).length;
  return { ok: true, base, extra, door: num(d.door) - doorBase, cost, shared, guests: guestsOf(d) - mean(plain.map(guestsOf)), net: extra * (1 - rt.buy.rate) + num(d.door) - doorBase - cost, n: plain.length };
}
// Extra guests needed to pay for a night.
function breakEven(db, today, cost, ticket) {
  const w = weeks(db, today, 8).filter(x => x.guests), g = sum(w, x => x.guests); if (!g) return null;
  const each = sum(w, x => x.sales - x.door - x.hire) / g * (1 - rates(db, today).buy.rate) + num(ticket); return each > 0 ? { guests: Math.ceil(num(cost) / each), each } : null;
}
function seriesScore(db, today) {
  const by = {}; for (const e of alive(db.events)) { if (e.date >= today || e.status === 'cancelled') continue; const r = eventResult(db, e); if (!r.ok) continue; const k = (e.series || e.name || '').trim(); (by[k] = by[k] || { name: k, runs: 0, net: 0, guests: 0, last: '' }); by[k].runs++; by[k].net += r.net / r.shared; by[k].guests += r.guests / r.shared; if (e.date > by[k].last) by[k].last = e.date; }
  return Object.values(by).map(s => { const avg = s.net / s.runs; return { ...s, avg, avgGuests: s.guests / s.runs, call: avg > 0 ? (s.runs >= 3 ? 'keep' : 'again') : (s.runs >= 3 ? 'stop' : 'change') }; }).sort((a, b) => b.avg - a.avg);
}

/* ---------- when the room is quiet ---------- */
function slots(db, today) { // average guests and sales for each weekday and part of the day, last 8 weeks
  const from = addDays(today, -56), rows = closed(db).filter(d => d.id >= from && d.id <= today && guestsOf(d) > 0), out = [];
  for (let wd = 0; wd < 7; wd++) for (const [k, name, a, b] of PARTS) {
    if (!partOpen(db, wd, k)) continue; const h = house(db).hours[wd], hrs = Math.min(h[1], b) - Math.max(h[0], a); if (hrs < 2) continue; const r = rows.filter(d => dow(d.id) === wd); if (r.length < 3) continue;
    const g = mean(r.map(d => num(d['g_' + k]))); out.push({ wd, part: k, name, guests: g, perHour: g / hrs, hrs, n: r.length });
  }
  const tot = sum(rows, guestsOf), spend = tot ? sum(rows, d => dayTotal(d) - num(d.door) - num(d.hire)) / tot : 0;
  for (const p of PARTS) { const s = out.filter(x => x.part === p[0]), mid = s.map(x => x.perHour).sort((x, y) => x - y), typical = mid.length ? (mid[Math.floor((mid.length - 1) / 2)] + mid[Math.ceil((mid.length - 1) / 2)]) / 2 : 0; s.forEach(x => { x.typical = typical * x.hrs; x.gap = Math.max(0, x.typical - x.guests); x.worth = x.gap * spend; }); }
  return out;
}
const weakSlots = (db, today) => slots(db, today).filter(s => s.gap >= 1).sort((a, b) => b.worth - a.worth);
function heat(db, today, n = 8) { // people in the room, by weekday and hour, from the door counter
  const from = addDays(today, -7 * n), by = {}, o = {};
  for (const c of alive(db.counts)) if (c.date >= from && c.date <= today) { const k = c.date + '|' + c.hour; by[k] = (by[k] || 0) + num(c.n); }
  for (const k in by) { const [d, h] = k.split('|'), q = dow(d) + '|' + h; (o[q] = o[q] || []).push(by[k]); }
  const r = {}; for (const q in o) r[q] = { avg: mean(o[q]), n: o[q].length }; return r;
}
const inRoom = (db, date, hour) => { const o = {}; for (const c of alive(db.counts)) if (c.date === date && c.hour <= hour && (!o[c.zone] || c.hour > o[c.zone].hour)) o[c.zone] = c; return o; };

/* ---------- work ---------- */
const AREAS_WORK = [['bar', 'Bar'], ['kitchen', 'Kitchen and coffee'], ['records', 'Record room'], ['sound', 'Sound and booth'], ['floor', 'Floor and door'], ['office', 'Office']];
function period(l, date) {
  if (l.every === 'week') return monday(date); if (l.every === 'month') return date.slice(0, 7); if (l.every === 'quarter') return date.slice(0, 4) + '-Q' + (Math.floor((+date.slice(5, 7) - 1) / 3) + 1); return date;
}
function isDue(db, l, date) {
  if (l._del || l.off) return false; if (l.every === 'event') return eventsOn(db, date).some(e => !l.kind || l.kind === e.kind);
  if (l.every === 'week') return ((dow(date) + 6) % 7) >= ((num(l.on) + 6) % 7); if (l.every === 'month') return +date.slice(8) >= Math.min(num(l.on) || 1, monthEnd(date));
  if (l.every === 'quarter') return (+date.slice(5, 7) - 1) % 3 === 0 ? +date.slice(8) >= (num(l.on) || 1) : true;
  return Array.isArray(l.days) && l.days.length ? l.days.includes(dow(date)) : isOpen(db, date);
}
const tickId = (l, date, item) => l.id + '|' + period(l, date) + '|' + item;
const itemsOf = l => l.items || [];
function progress(db, l, date) { const it = itemsOf(l), done = it.filter(i => { const t = db.ticks[tickId(l, date, i.id)]; return t && !t._del && t.done; }).length; return { done, of: it.length, all: it.length > 0 && done === it.length }; }
const WHEN = ['open', 'mid', 'close', 'any'];
const dueLists = (db, date) => alive(db.lists).filter(l => isDue(db, l, date)).sort((a, b) => WHEN.indexOf(a.when || 'any') - WHEN.indexOf(b.when || 'any') || (a.name < b.name ? -1 : 1));

/* ---------- stock, menu, records ---------- */
const lowStock = db => alive(db.items).filter(i => has(i.have) && num(i.par) > 0 && num(i.have) <= num(i.min)).map(i => ({ ...i, buy: Math.max(0, num(i.par) - num(i.have)) }));
const pour = m => num(m.price) > 0 && has(m.cost) ? num(m.cost) / num(m.price) * 100 : null;
const inStock = db => alive(db.records).filter(r => !r.sold);
const oldRecords = (db, today, days = 90) => inStock(db).filter(r => r.added && daysBetween(r.added, today) >= days);
const priceFor = (cost, pct) => { const p = num(cost) / (num(pct) / 100 || .3); return Math.max(1, Math.round(p)); };

/* ---------- targets and handing over ---------- */
const METRICS = {
  sales: ['Sales a week', '$', 1], profit: ['Left over a week, after bills', '$', 1], prime: ['Buying plus staff, share of sales', '%', -1], laborPct: ['Staff cost, share of sales', '%', -1], buyPct: ['Buying, share of sales', '%', -1],
  spend: ['Spend per guest', '$', 1], guests: ['Guests a week', '', 1], g_day: ['Daytime guests a week', '', 1], coffee: ['Coffee sales a week', '$', 1], records: ['Record sales a week', '$', 1], hire: ['Private event income a week', '$', 1],
  lists: ['Checklists finished', '%', 1], manual: ['A number you type in', '', 1],
};
function listScore(db, mon) { let a = 0, b = 0; for (let i = 0; i < 7; i++) { const d = addDays(mon, i); for (const l of alive(db.lists)) { if (l.every !== 'day' || !isDue(db, l, d)) continue; if (l.since && d < l.since) continue; const p = progress(db, l, d); a += p.done; b += p.of; } } return b ? a / b * 100 : null; }
function kpiWeeks(db, k, today, n = 12) {
  const m = monday(today), o = [];
  for (let i = n; i >= 1; i--) { const mon = addDays(m, -7 * i); let v = null; if (k.metric === 'manual') { const r = db.kpivals[k.id + '|' + mon]; v = r && !r._del && has(r.value) ? num(r.value) : null; } else if (k.metric === 'lists') v = listScore(db, mon); else { const w = week(db, mon); v = w.days && w.days >= Math.min(w.open, 7) * .6 ? w[k.metric] : null; } o.push({ mon, v }); } return o;
}
function kpiState(db, k, today) {
  const dir = k.metric === 'manual' ? (k.lower ? -1 : 1) : (METRICS[k.metric] || METRICS.sales)[2], need = Math.max(1, num(k.weeks) || 4), h = kpiWeeks(db, k, today, Math.max(12, need)), good = v => v != null && (dir > 0 ? v >= num(k.target) : v <= num(k.target));
  let run = 0; for (let i = h.length - 1; i >= 0 && good(h[i].v); i--) run++;
  const last = h[h.length - 1].v; return { dir, need, run, hit: run >= need, last, good: good(last), weeks: h, share: Math.min(1, run / need) };
}
// A duty is safe to hand over once somebody else owns it, a guide explains it and a second person can cover.
function dutyState(db, d) { const own = db.people[d.who], g = d.guide && db.guides[d.guide], ok = { moved: !!own && !own._del && own.role !== 'owner', guide: !!g && !g._del, cover: !!d.cover && d.cover !== d.who && !!db.people[d.cover] && !db.people[d.cover]._del }; return { ...ok, done: ok.moved && ok.guide && ok.cover }; }
function stageState(db, s, today) {
  const ks = alive(db.kpis).filter(k => k.stage === s.id).map(k => ({ k, s: kpiState(db, k, today) })), ds = alive(db.duties).filter(d => d.stage === s.id).map(d => ({ d, s: dutyState(db, d) })), n = ks.length + ds.length;
  return { kpis: ks, duties: ds, done: ks.filter(x => x.s.hit).length + ds.filter(x => x.s.done).length, of: n, ready: ks.length > 0 && ks.every(x => x.s.hit) && ds.every(x => x.s.done) };
}
const ownerHours = db => sum(alive(db.duties).filter(d => { const p = db.people[d.who]; return !p || p._del || p.role === 'owner'; }), d => d.hours);

/* ---------- ideas ---------- */
// Scores each idea by: does it fill a slot that is really quiet, does it suit the crowd and the people, did it work before.
function rankIdeas(db, all, today, opt = {}) {
  const weak = weakSlots(db, today), crowds = house(db).crowds || [], top = weak[0] ? weak[0].worth : 0, series = seriesScore(db, today), next = alive(db.dates).filter(d => d.date >= today && daysBetween(today, d.date) <= 75).sort((a, b) => a.date < b.date ? -1 : 1), voices = alive(db.voices);
  return all.map(i => {
    const st = db.ideas[i.id] || {}, why = []; let score = 10 - num(i.effort) * 2;
    const fit = weak.filter(s => (i.parts || i.days) && (!i.parts || i.parts.includes(s.part)) && (!i.days || i.days.includes(s.wd)))[0];
    if (fit && top) { score += 40 * fit.worth / top; why.push({ kind: 'slot', slot: fit }); }
    const c = (i.crowds || []).filter(x => crowds.includes(x)); if (c.length) { score += Math.min(18, 8 * c.length); why.push({ kind: 'crowd', crowds: c }); }
    const v = voices.find(x => (x.tags || []).some(t => (i.tags || []).includes(t))); if (v) { score += 12; why.push({ kind: 'voice', who: v.id }); }
    const d = next.find(x => (x.tags || []).some(t => (i.tags || []).includes(t))); if (d) { score += 16; why.push({ kind: 'date', date: d }); }
    const s = series.find(x => x.name === i.name); if (s) { score += s.avg > 0 ? 25 : -40; why.push({ kind: 'result', s }); }
    if (i.own) score += 10; return { ...i, state: st.state || '', until: st.until || '', score, why, fit };
  }).filter(i => i.state !== 'no' && !(i.until && i.until > today)).filter(i => !opt.part || !i.parts || i.parts.includes(opt.part)).sort((a, b) => b.score - a.score);
}

/* ---------- what to do next, biggest first ---------- */
function moves(db, today) {
  const o = [], yday = addDays(today, -1), plan = cashPlan(db, today), ws = weeks(db, today, 8).filter(w => w.days);
  for (let i = 7; i >= 1; i--) { const d = addDays(today, -i); if (isOpen(db, d) && closed(db).length && !(db.days[d] && !db.days[d]._del && dayTotal(db.days[d]))) { o.push({ kind: 'close', date: d, rank: 1e9 - i }); break; } }
  if (plan.ok && plan.short) o.push({ kind: 'cash', plan, rank: 1e8 });
  const last = ws[ws.length - 1], pt = num(house(db).primeTarget) || 60;
  if (last && last.prime != null && last.prime > pt) o.push({ kind: 'prime', w: last, target: pt, worth: last.sales * (last.prime - pt) / 100, rank: last.sales * (last.prime - pt) / 100 });
  const weak = weakSlots(db, today)[0]; if (weak) o.push({ kind: 'quiet', slot: weak, worth: weak.worth, rank: weak.worth });
  const bad = seriesScore(db, today).find(s => s.call === 'stop' && daysBetween(s.last, today) < 45); if (bad) o.push({ kind: 'stop', s: bad, worth: -bad.avg, rank: -bad.avg });
  const cold = alive(db.inquiries).filter(q => ['new', 'quoted'].includes(q.stage) && (!q.touched || daysBetween(q.touched, today) >= 2)); if (cold.length) o.push({ kind: 'inquiry', list: cold, worth: sum(cold, q => q.value), rank: Math.max(500, sum(cold, q => q.value) * .3) });
  const low = lowStock(db); if (low.length) o.push({ kind: 'stock', list: low, rank: 300 });
  const old = oldRecords(db, today); if (old.length >= 5) o.push({ kind: 'records', list: old, worth: sum(old, r => r.price), rank: sum(old, r => r.price) * .2 });
  return o.sort((a, b) => b.rank - a.rank);
}
// People on shift against what the forecast can carry.
function staffPlan(db, date) {
  const f = forecast(db, date), sh = alive(db.shifts).filter(s => s.date === date), hrs = s => { let h = num(s.to) - num(s.from); return h > 0 ? h : 0; }, cost = sum(sh, s => hrs(s) * num((db.rates[s.who] || {}).rate)), t = num(house(db).laborTarget) || 30;
  return { f, shifts: sh, hours: sum(sh, hrs), cost, budget: f.ok ? f.value * t / 100 : null, target: t, unrated: sh.filter(s => !num((db.rates[s.who] || {}).rate)).length };
}

/* ---------- bringing in history ---------- */
function csv(text) {
  const rows = []; let r = [], c = '', q = false; text = text.replace(/^\ufeff/, ''); const sep = (text.split('\n')[0].match(/\t/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === sep) { r.push(c); c = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; r.push(c); c = ''; if (r.some(x => x.trim())) rows.push(r); r = []; } else c += ch; }
  r.push(c); if (r.some(x => x.trim())) rows.push(r); return rows.map(x => x.map(y => y.trim()));
}
function readDate(s) {
  s = String(s || '').trim(); let m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})(\D|$)/), y, mo, d;
  if (m) [, y, mo, d] = m; else if ((m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})/))) [, mo, d, y] = m; else { const t = /[a-z]{3}/i.test(s) && /\d{4}/.test(s) ? new Date(s) : null; return t && !isNaN(t) ? iso(t) : null; }
  y = +y < 100 ? 2000 + +y : +y; const t = new Date(y, mo - 1, +d, 12); return t.getMonth() === mo - 1 && t.getDate() === +d ? iso(t) : null;
}
const COLS = [['date', 'Date', /date|^day$/i], ['bar', 'Bar', /bar|drink|liquor|alcohol|cocktail|beverage/i], ['food', 'Food', /food|kitchen/i], ['coffee', 'Coffee', /coffee|cafe/i], ['records', 'Records', /record|vinyl|retail|merch/i], ['door', 'Tickets and door', /door|ticket|cover charge/i], ['hire', 'Private events', /private|hire|rental|banquet/i], ['g_day', 'Daytime guests', /day.*(guest|cover)|lunch.*(guest|cover)/i], ['g_eve', 'Evening guests', /(eve|dinner).*(guest|cover)/i], ['g_late', 'Late guests', /late.*(guest|cover)/i], ['labor', 'Staff cost', /labou?r|staff|wage|payroll/i], ['buys', 'Buying', /cogs|purchas|buying|cost of/i]];
const guessCols = head => { const used = new Set(), o = {}; const order = COLS.filter(c => c[0].startsWith('g_')).concat(COLS.filter(c => !c[0].startsWith('g_'))); for (const [k, , re] of order) { const i = head.findIndex((h, j) => !used.has(j) && re.test(h)); if (i >= 0) { used.add(i); o[k] = i; } } return o; };
function readDays(rows, map) { // several rows for one date are added up
  const by = {}, bad = []; rows.forEach((r, i) => { const d = readDate(r[map.date]); if (!d) { bad.push(i + 2); return; } const o = by[d] = by[d] || {}; for (const [k] of COLS) { if (k === 'date' || map[k] == null || map[k] < 0) continue; const raw = r[map[k]]; if (raw === undefined || raw === '') continue; const v = num(raw.replace(/^\((.*)\)$/, '-$1')); o[k] = Math.round(((o[k] || 0) + v) * 100) / 100; } }); return { days: by, bad };
}

/* ---------- who may do what ---------- */
// 0 cannot see, 1 can see, 2 can add and change, 3 can also delete.
// The same block is in readtheroom/core.js and readtheroom-sync/worker.js. A test checks that they match.
const AREAS = ['room', 'close', 'money', 'events', 'grow', 'work', 'guides', 'records', 'stock', 'handover', 'setup'];
const ROLES = { owner: '33333333333', gm: '33333333322', lead: '22021222200', staff: '20010112200' };
const RULES = {
  settings: ['setup'], people: ['setup'], days: ['close', 'money'], counts: ['room', 2], bills: ['money'], cash: ['money'], rates: ['money'], events: ['events'], evcosts: ['money'], inquiries: ['money'], lists: ['work'], ticks: ['work'], log: ['work'], shifts: ['work'],
  guides: ['guides'], photos: ['guides', 'work'], records: ['records'], items: ['stock'], menu: ['stock'], ideas: ['grow'], voices: ['grow'], posts: ['grow'], dates: ['grow'], kpis: ['handover'], kpivals: ['handover'], stages: ['handover'], duties: ['handover'],
};
const OPEN = ['settings', 'people']; // every screen needs these to work
const ANYONE_ADDS = ['ticks', 'log', 'photos']; // ticking a job needs only "can see"
const rolesOf = p => p && ROLES[p.role] ? [p.role] : [];
function levelsFor(p) { const o = {}; AREAS.forEach((a, i) => o[a] = Math.max(0, ...rolesOf(p).map(r => +ROLES[r][i] || 0))); return o; }
const most = (lv, t) => Math.max(...RULES[t].filter(a => typeof a === 'string').map(a => lv[a] || 0));
const canSeeTable = (lv, t) => OPEN.includes(t) || most(lv, t) >= 1;
/* ---------- end of who may do what ---------- */

return { TABLES, patch, merge, alive, iso, parse, addDays, dow, daysBetween, monday, monthEnd, bizDate, bizHour, num, has, sum, mean, STREAMS, PARTS, partName, partOpen, house, hoursOn, isOpen, capacity, dayTotal, guestsOf, closed, eventsOn, forecast, rates, billsBetween, weeklyBills, week, weeks, cashPlan, COSTS, costOf, eventResult, breakEven, seriesScore, slots, weakSlots, heat, inRoom, AREAS_WORK, period, isDue, tickId, progress, WHEN, dueLists, lowStock, pour, inStock, oldRecords, priceFor, METRICS, listScore, kpiWeeks, kpiState, dutyState, stageState, ownerHours, rankIdeas, moves, staffPlan, csv, readDate, COLS, guessCols, readDays, AREAS, ROLES, RULES, OPEN, ANYONE_ADDS, rolesOf, levelsFor, most, canSeeTable };
});
