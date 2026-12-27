// Nexus core: every calculation, no page access, so it can be tested with node.
(function (root, make) { const m = make(); if (typeof module === 'object') module.exports = m; else root.Core = m; })(this, function () {
'use strict';
const TYPES = {
  work: { label: 'Work', color: '#338ced' }, food: { label: 'Food and drink', color: '#e76624' }, travel: { label: 'Travel', color: '#00a888' },
  social: { label: 'Parties and social', color: '#d28e05' }, family: { label: 'Family', color: '#e24d8b' }, sports: { label: 'Sports', color: '#0aac23' },
  music: { label: 'Music', color: '#9887ef' }, school: { label: 'School', color: '#eb6263' }
};
const TYPE_KEYS = Object.keys(TYPES);
const CLOSE = { 1: { label: 'We know each other', raw: 0.6 }, 2: { label: 'Friendly', raw: 1.6 }, 3: { label: 'Very close', raw: 4 } };
const FADES = { fast: { label: 'Quickly (half in 3 months)', days: 90 }, normal: { label: 'Normally (half in 9 months)', days: 270 }, slow: { label: 'Slowly (half in 2 years)', days: 730 }, never: { label: 'Never', days: 0 } };
const DAY = 864e5;

const uid = () => { let s = ''; const a = 'abcdefghijkmnpqrstuvwxyz23456789', r = new Uint8Array(10); globalThis.crypto.getRandomValues(r); for (const b of r) s += a[b % 32]; return s; };
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const today = () => iso(new Date());
const num = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY);
const fromNum = n => new Date(n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => num(b) - num(a);
const isDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && fromNum(num(s)) === s;
const own = (o, k) => o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
const pairKey = (a, b) => a < b ? a + '|' + b : b + '|' + a;

const newUniverse = (name, meName, now = Date.now()) => { const me = uid(); return { id: uid(), name, meId: me, fade: 'normal', t: now, people: { [me]: { id: me, name: meName, t: now } }, moments: {}, ties: {}, gone: {} }; };

/* Changes. Each stamps the record so two copies can be merged later. */
const put = (u, table, rec, now = Date.now()) => { const id = rec.id || uid(), old = own(u[table], id) || {}; u[table][id] = { ...old, ...rec, id, t: Math.max(now, (old.t || 0) + 1) }; delete u.gone[id]; return id; };
const del = (u, table, id, now = Date.now()) => {
  if (table === 'people') {
    if (id === u.meId) throw Error('You cannot remove yourself');
    for (const m of Object.values(u.moments)) if (m.who.includes(id)) put(u, 'moments', { id: m.id, who: m.who.filter(x => x !== id) }, now);
    for (const t of Object.values(u.ties)) if (t.a === id || t.b === id) del(u, 'ties', t.id, now);
  }
  u.gone[id] = Math.max(now, ((own(u[table], id) || {}).t || 0) + 1); delete u[table][id];
};
// Put back an earlier copy. Anything that differs is stamped as new, so an undone delete is not deleted again by a merge.
const restore = (cur, old, now = Date.now()) => {
  const u = JSON.parse(JSON.stringify(old));
  for (const tb of ['people', 'moments', 'ties']) {
    for (const r of Object.values(u[tb])) { const c = own(cur[tb], r.id); if (!c || JSON.stringify(c) !== JSON.stringify(r)) r.t = Math.max(now, ((c && c.t) || 0) + 1, (own(cur.gone, r.id) || 0) + 1); }
    for (const id of Object.keys(cur[tb])) if (!own(u[tb], id)) u.gone[id] = Math.max(now, cur[tb][id].t + 1);
  }
  u.t = Math.max(now, (cur.t || 0) + 1);
  return u;
};
const addNames = (u, text, tie, now = Date.now()) => {
  const have = new Set(Object.values(u.people).map(p => p.name.toLowerCase())), added = [], skipped = [];
  for (const raw of text.split(/[\n,;\t]+/)) {
    const name = raw.replace(/^[\s\-*•\d.)]+(?=\p{L})/u, '').replace(/\s+/g, ' ').trim().slice(0, 80); if (!name) continue;
    if (have.has(name.toLowerCase())) { skipped.push(name); continue; }
    have.add(name.toLowerCase()); const id = put(u, 'people', { name }, now); added.push(id);
    if (tie) put(u, 'ties', { a: u.meId, b: id, type: tie.type, close: tie.close }, now);
  }
  return { added, skipped };
};

/* The graph. Nothing about strength is stored: it is worked out from moments and ties each time. */
// A shared moment is worth more when fewer people were there, and fades with age.
const momentWeight = n => 1 / Math.sqrt(Math.max(1, n - 1));
const toStrength = raw => 10 * (1 - Math.exp(-raw / 2.5));
function graph(u, { at = today(), types = null } = {}) {
  const half = (own(FADES, u.fade) || FADES.normal).days, T = num(at), edges = new Map(), adj = new Map();
  for (const id of Object.keys(u.people)) adj.set(id, []);
  const edge = (a, b) => { const k = pairKey(a, b); let e = edges.get(k); if (!e) { e = { key: k, a: a < b ? a : b, b: a < b ? b : a, raw: 0, types: {}, moments: [], ties: [], last: null, first: null }; edges.set(k, e); } return e; };
  const add = (e, type, w) => { e.raw += w; e.types[type] = (e.types[type] || 0) + w; };
  for (const m of Object.values(u.moments)) {
    const d = num(m.date); if (d > T || (types && !types.has(m.type))) continue;
    const who = m.who.filter(x => adj.has(x)), w = momentWeight(who.length) * (half ? Math.pow(0.5, (T - d) / half) : 1);
    for (let i = 0; i < who.length; i++) for (let j = i + 1; j < who.length; j++) {
      const e = edge(who[i], who[j]); add(e, m.type, w); e.moments.push(m.id);
      if (!e.last || m.date > e.last) e.last = m.date; if (!e.first || m.date < e.first) e.first = m.date;
    }
  }
  for (const t of Object.values(u.ties)) {
    if (!adj.has(t.a) || !adj.has(t.b) || t.a === t.b || (types && !types.has(t.type)) || (t.since && num(t.since) > T)) continue;
    const e = edge(t.a, t.b); add(e, t.type, CLOSE[t.close].raw); e.ties.push(t.id); if (t.since && (!e.first || t.since < e.first)) e.first = t.since;
  }
  for (const e of edges.values()) {
    e.strength = toStrength(e.raw); e.main = Object.keys(e.types).sort((x, y) => e.types[y] - e.types[x] || (x < y ? -1 : 1))[0];
    e.moments.sort((x, y) => u.moments[y].date.localeCompare(u.moments[x].date));
    adj.get(e.a).push({ id: e.b, e }); adj.get(e.b).push({ id: e.a, e });
  }
  for (const l of adj.values()) l.sort((x, y) => y.e.strength - x.e.strength || (x.id < y.id ? -1 : 1));
  return { edges, adj, at, get: (a, b) => edges.get(pairKey(a, b)) };
}
const word = s => s >= 7 ? 'Close' : s >= 3.5 ? 'Regular' : s >= 1 ? 'Light' : 'Faded';
const mainType = (g, id) => { const t = {}; for (const { e } of g.adj.get(id) || []) for (const k in e.types) t[k] = (t[k] || 0) + e.types[k]; return Object.keys(t).sort((a, b) => t[b] - t[a] || (a < b ? -1 : 1))[0] || null; };

function hops(g, from) { const d = new Map([[from, 0]]), q = [from]; for (let i = 0; i < q.length; i++) for (const { id } of g.adj.get(q[i]) || []) if (!d.has(id)) { d.set(id, d.get(q[i]) + 1); q.push(id); } return d; }
// Fewest steps first; among those, the route with the strongest links.
function path(g, from, to) {
  if (!g.adj.has(from) || !g.adj.has(to)) return null; if (from === to) return [from];
  const d = hops(g, from); if (!d.has(to)) return null;
  const best = new Map([[from, { s: 0, prev: null }]]), order = [...d.keys()];
  for (const id of order) for (const { id: n, e } of g.adj.get(id)) if (d.get(n) === d.get(id) + 1) { const s = best.get(id).s + e.strength, b = best.get(n); if (!b || s > b.s) best.set(n, { s, prev: id }); }
  const out = []; for (let x = to; x; x = best.get(x).prev) out.unshift(x); return out;
}

// Circles of people who spend time together: move each person to whichever circle they are most tied to, until it settles.
function circles(g, without) {
  const ids = [...g.adj.keys()].filter(x => x !== without).sort(), c = new Map(ids.map(x => [x, x])), k = new Map(), tot = new Map(); let m2 = 0;
  for (const x of ids) { let s = 0; for (const n of g.adj.get(x)) if (n.id !== without) s += n.e.raw; k.set(x, s); tot.set(x, s); m2 += s; }
  if (m2) for (let pass = 0, moved = true; moved && pass < 30; pass++) {
    moved = false;
    for (const x of ids) {
      const here = c.get(x), kx = k.get(x), w = new Map([[here, 0]]); if (!kx) continue;
      for (const n of g.adj.get(x)) if (n.id !== without) w.set(c.get(n.id), (w.get(c.get(n.id)) || 0) + n.e.raw);
      tot.set(here, tot.get(here) - kx); let best = here, gain = w.get(here) - tot.get(here) * kx / m2;
      for (const [q, v] of w) { const y = v - tot.get(q) * kx / m2; if (y > gain + 1e-9) { gain = y; best = q; } }
      tot.set(best, tot.get(best) + kx); if (best !== here) { c.set(x, best); moved = true; }
    }
  }
  const out = new Map(); for (const x of ids) { const q = c.get(x); if (!out.has(q)) out.set(q, []); out.get(q).push(x); }
  return [...out.values()].map(l => l.sort((a, b) => k.get(b) - k.get(a) || (a < b ? -1 : 1))).sort((a, b) => b.length - a.length || (a[0] < b[0] ? -1 : 1));
}

// How often someone sits on the shortest route between two others (Brandes).
function bridges(g, without) {
  const ids = [...g.adj.keys()].filter(x => x !== without), cb = new Map(ids.map(x => [x, 0]));
  for (const s of ids) {
    const st = [], P = new Map(), sg = new Map([[s, 1]]), d = new Map([[s, 0]]), q = [s];
    for (let i = 0; i < q.length; i++) { const v = q[i]; st.push(v); for (const { id: w } of g.adj.get(v)) { if (w === without) continue; if (!d.has(w)) { d.set(w, d.get(v) + 1); q.push(w); } if (d.get(w) === d.get(v) + 1) { sg.set(w, (sg.get(w) || 0) + sg.get(v)); if (!P.has(w)) P.set(w, []); P.get(w).push(v); } } }
    const dl = new Map(); while (st.length) { const w = st.pop(); for (const v of P.get(w) || []) dl.set(v, (dl.get(v) || 0) + sg.get(v) / sg.get(w) * (1 + (dl.get(w) || 0))); if (w !== s) cb.set(w, cb.get(w) + (dl.get(w) || 0)); }
  }
  return [...cb].map(([id, v]) => ({ id, pairs: v / 2 })).filter(x => x.pairs > 0.5).sort((a, b) => b.pairs - a.pairs);
}

// Who has gone quiet: past the rhythm you chose, or well past the usual gap between times you met.
function catchUp(u, at = today()) {
  const g = graph(u, { at }), out = [];
  for (const p of Object.values(u.people)) {
    if (p.id === u.meId) continue; const e = g.get(u.meId, p.id); if (!e) continue;
    const planned = Object.values(u.moments).filter(m => m.date > at && m.who.includes(p.id) && m.who.includes(u.meId)).map(m => m.date).sort()[0];
    if (planned) continue;
    const dates = [...new Set(e.moments.map(i => u.moments[i].date))].sort(), since = e.last ? daysBetween(e.last, at) : null;
    let limit = p.every || 0, why = 'chosen';
    if (!limit) { if (since === null) continue; const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i], d)).sort((a, b) => a - b); limit = gaps.length ? Math.max(45, gaps[gaps.length >> 1] * 1.5) : 180; why = gaps.length ? 'usual' : 'once'; }
    if (since === null) out.push({ id: p.id, since, limit, why, over: 1.5 });
    else if (since > limit) out.push({ id: p.id, since, limit, why, over: since / limit });
  }
  return out.sort((a, b) => b.over * (1 + (g.get(u.meId, b.id).strength) / 5) - a.over * (1 + (g.get(u.meId, a.id).strength) / 5));
}

// Pairs you know who have no link, ranked by how much they have in common.
function introductions(u, g, limit = 6) {
  const mine = (g.adj.get(u.meId) || []).filter(x => x.e.strength >= 1).slice(0, 80), out = [];
  for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
    const a = mine[i], b = mine[j]; if (g.get(a.id, b.id)) continue;
    const nb = new Set(g.adj.get(b.id).map(x => x.id)), mutual = g.adj.get(a.id).map(x => x.id).filter(x => x !== u.meId && nb.has(x));
    const shared = Object.keys(a.e.types).filter(t => b.e.types[t]); if (!mutual.length && !shared.length) continue;
    out.push({ a: a.id, b: b.id, mutual, shared, score: mutual.length + 2 * shared.length + Math.min(a.e.strength, b.e.strength) / 3 });
  }
  out.sort((x, y) => y.score - x.score); const used = {}, pick = [];
  for (const o of out) { if ((used[o.a] || 0) >= 2 || (used[o.b] || 0) >= 2) continue; used[o.a] = (used[o.a] || 0) + 1; used[o.b] = (used[o.b] || 0) + 1; pick.push(o); if (pick.length >= limit) break; }
  return pick;
}

// Where everyone goes on the map. Distance from the centre is closeness; neighbours on a ring belong to the same circle.
function layout(g, centre, order = circles(g, centre).flat()) {
  const pos = new Map([[centre, { x: 0, y: 0, z: 0, s: 10 }]]), n = order.length || 1;
  order.forEach((id, i) => {
    const e = g.get(centre, id), a = i / n * Math.PI * 2, s = e ? e.strength : 0; let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const r = e ? ringOf(s) : 10 + (h % 7) / 7;
    pos.set(id, { x: Math.cos(a) * r, z: Math.sin(a) * r, y: ((h % 100) / 100 - 0.5) * r * 0.1, s, far: !e });
  });
  return pos;
}
const ringOf = s => 2.4 + (10 - s) / 10 * 6.4;

/* Reading files and links. Nothing from outside is trusted. */
const okId = s => typeof s === 'string' && /^[a-z0-9]{6,40}$/i.test(s) && !(s in {});
const str = (s, n) => typeof s === 'string' ? s.slice(0, n) : undefined;
const stamp = t => Number.isFinite(t) && t > 0 ? Math.min(t, Date.now()) : 1;
const tidy = o => { for (const k in o) if (o[k] === undefined) delete o[k]; return o; };
function clean(x) {
  if (!x || typeof x !== 'object' || !okId(x.id) || !x.people || typeof x.people !== 'object') throw Error('This is not a Nexus file.');
  const u = { id: x.id, name: str(x.name, 80) || 'Untitled', meId: x.meId, fade: own(FADES, x.fade) ? x.fade : 'normal', t: stamp(x.t), people: {}, moments: {}, ties: {}, gone: {} };
  const each = (o, f) => { for (const r of Object.values(o && typeof o === 'object' ? o : {}).slice(0, 20000)) if (r && okId(r.id)) f(r); };
  each(x.people, p => { const name = (str(p.name, 80) || '').trim(); if (name) u.people[p.id] = tidy({ id: p.id, name, note: str(p.note, 4000), every: [7, 14, 30, 90, 180, 365].includes(p.every) ? p.every : p.every === 0 ? 0 : undefined, photo: p.photo === '' || (typeof p.photo === 'string' && p.photo.length < 3e5 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.photo)) ? p.photo : undefined, t: stamp(p.t) }); });
  each(x.moments, m => { if (isDate(m.date) && Array.isArray(m.who)) u.moments[m.id] = tidy({ id: m.id, name: (str(m.name, 120) || '').trim() || 'Untitled', type: own(TYPES, m.type) ? m.type : 'social', date: m.date, place: str(m.place, 120), note: str(m.note, 4000), who: [...new Set(m.who.filter(okId))], t: stamp(m.t) }); });
  each(x.ties, t => { if (okId(t.a) && okId(t.b) && t.a !== t.b) u.ties[t.id] = tidy({ id: t.id, a: t.a, b: t.b, type: own(TYPES, t.type) ? t.type : 'social', close: own(CLOSE, t.close) ? +t.close : 1, label: str(t.label, 80), since: isDate(t.since) ? t.since : undefined, t: stamp(t.t) }); });
  if (x.gone && typeof x.gone === 'object') for (const id of Object.keys(x.gone)) if (okId(id)) u.gone[id] = stamp(x.gone[id]);
  if (!Object.keys(u.people).length) throw Error('This Nexus file has nobody in it.');
  if (!own(u.people, u.meId)) u.meId = null;
  prune(u); return u;
}
const prune = u => { for (const m of Object.values(u.moments)) m.who = m.who.filter(x => own(u.people, x)); for (const t of Object.values(u.ties)) if (!own(u.people, t.a) || !own(u.people, t.b)) delete u.ties[t.id]; };
// Combine two copies of one universe. The newest version of each record wins; who "you" are stays as it is here.
function merge(mine, theirs) {
  const u = JSON.parse(JSON.stringify(mine)), n = { added: 0, changed: 0, removed: 0 };
  for (const id in theirs.gone) u.gone[id] = Math.max(u.gone[id] || 0, theirs.gone[id]);
  if (own(u.people, u.meId)) delete u.gone[u.meId];
  for (const tb of ['people', 'moments', 'ties']) {
    for (const r of Object.values(theirs[tb])) { const m = own(u[tb], r.id); if ((u.gone[r.id] || 0) >= r.t) continue; if (!m) { u[tb][r.id] = { ...r }; n.added++; } else if (r.t > m.t) { u[tb][r.id] = { ...m, ...r }; n.changed++; } }
    for (const id of Object.keys(u[tb])) if ((u.gone[id] || 0) >= u[tb][id].t) { delete u[tb][id]; n.removed++; } else delete u.gone[id];
  }
  prune(u); return { u, n };
}
// A copy for someone else: photos never go in a link, notes only if asked.
const forSharing = (u, { notes = false, photos = false } = {}) => {
  const c = JSON.parse(JSON.stringify(u));
  for (const p of Object.values(c.people)) { delete p.every; if (!photos) delete p.photo; if (!notes) delete p.note; }
  if (!notes) for (const m of Object.values(c.moments)) delete m.note;
  return c;
};
async function pack(o) { const b = await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(); let s = ''; for (const c of new Uint8Array(b)) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
async function unpack(s) {
  const b = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), r = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > 2e7) throw Error('This link holds too much data.'); parts.push(value); }
  return JSON.parse(await new Blob(parts).text());
}

/* Example data: invented people, dates counted back from today so it always looks current. */
function example(at = today()) {
  const u = newUniverse('Example', 'You', 1), T = num(at), id = { You: u.meId };
  for (const n of 'Priya Marcus Lena Theo Amara Jonah Wen Sofia Dev Hana Oscar Ruth Malik Ingrid Pablo Nell Kofi Tess Yusuf Cora Felix Bea Anton Mina'.split(' ')) id[n] = put(u, 'people', { name: n }, 1);
  const tie = (a, b, type, close, label) => put(u, 'ties', { a: id[a], b: id[b], type, close, label }, 1);
  tie('You', 'Ruth', 'family', 3, 'Sister'); tie('You', 'Oscar', 'family', 3, 'Dad'); tie('Ruth', 'Oscar', 'family', 3, 'Father and daughter'); tie('Ruth', 'Felix', 'family', 3, 'Married'); tie('Priya', 'Dev', 'family', 3, 'Siblings'); tie('You', 'Priya', 'school', 2, 'College roommates'); tie('Cora', 'Anton', 'work', 2, 'Business partners'); tie('Lena', 'Theo', 'family', 3, 'Engaged');
  const mo = (ago, name, type, place, who) => put(u, 'moments', { name, type, date: fromNum(T - ago), place, who: who.split(' ').map(n => id[n]) }, 1);
  mo(610, 'Graduation dinner', 'school', 'Halyard Hall', 'You Priya Marcus Lena Wen'); mo(560, 'Lake cabin weekend', 'travel', 'Lake Orrin', 'You Priya Marcus Lena Theo'); mo(500, 'First day drinks', 'work', 'The Copper Tap', 'You Amara Jonah Sofia Malik');
  mo(455, 'Winter gathering', 'family', 'Ruth\'s place', 'You Ruth Oscar Felix Bea'); mo(410, 'Climbing trip', 'sports', 'Red Shelf', 'You Marcus Kofi Tess'); mo(372, 'Product launch', 'work', 'Studio 9', 'You Amara Jonah Sofia Malik Cora Anton'); mo(330, 'Basement show', 'music', 'The Boiler Room', 'You Theo Lena Yusuf Nell');
  mo(300, 'Dev\'s birthday', 'social', 'Rooftop on 5th', 'You Priya Dev Hana Wen Pablo'); mo(262, 'Five-a-side', 'sports', 'Mill Street pitch', 'Marcus Kofi Tess Pablo Malik'); mo(240, 'Ramen night', 'food', 'Kaido', 'You Amara Hana'); mo(205, 'Coast road trip', 'travel', 'Highway 1', 'You Marcus Kofi Tess Priya');
  mo(181, 'Cora\'s gallery opening', 'social', 'Northlight', 'Cora Anton Ingrid Mina Sofia Yusuf'); mo(160, 'Dumpling class', 'food', 'Wen\'s kitchen', 'You Wen Hana Priya'); mo(133, 'Quarterly offsite', 'work', 'Fern Lodge', 'You Amara Jonah Sofia Malik'); mo(118, 'Jazz in the park', 'music', 'Linden Park', 'You Yusuf Nell Theo Lena Ingrid');
  mo(96, 'Family lunch', 'family', 'Dad\'s place', 'You Ruth Oscar Felix Bea'); mo(74, 'Climbing gym', 'sports', 'Grip', 'You Kofi Tess'); mo(52, 'Housewarming', 'social', 'Amara\'s flat', 'You Amara Jonah Priya Hana Nell'); mo(39, 'Climbing gym', 'sports', 'Grip', 'You Kofi Tess Marcus'); mo(25, 'Lunch', 'food', 'Kaido', 'You Amara'); mo(12, 'Record fair', 'music', 'Old Exchange', 'You Yusuf Nell'); mo(4, 'Sunday roast', 'food', 'Ruth\'s place', 'You Ruth Oscar Felix');
  mo(-9, 'Night hike', 'sports', 'Red Shelf', 'You Kofi Tess Priya'); return u;
}
return { TYPES, TYPE_KEYS, CLOSE, FADES, uid, iso, today, num, fromNum, daysBetween, isDate, own, pairKey, newUniverse, put, del, restore, addNames, graph, word, mainType, hops, path, circles, bridges, catchUp, introductions, layout, ringOf, clean, merge, forSharing, pack, unpack, example };
});
