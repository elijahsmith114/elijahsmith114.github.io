// FlowOps sync: keeps one company's records in a Cloudflare D1 database and merges changes from every device.
// Bindings: DB (a D1 database) and TEAM_CODE (a secret, at least 20 characters).
// merge() must stay the same as merge() in flowops/core.js.
const ORIGINS = ['https://elijahsmith114.github.io', 'http://localhost:8766'];
const TABLES = new Set(['settings', 'people', 'places', 'suppliers', 'items', 'levels', 'kits', 'services', 'customers', 'sites', 'visits', 'jobs', 'needs', 'moves', 'pos', 'polines', 'receipts', 'invoices', 'payments', 'followups', 'duties', 'answers', 'dutylog', 'keep', 'prices', 'quotes', 'problems', 'bills', 'guides']);
const MAX_BODY = 2 * 1024 * 1024, PAGE = 400, MAX_PAGE_BYTES = 3e6, SLACK = 5 * 60 * 1000;
let ready = false;

const cors = req => { const o = req.headers.get('Origin') || ''; return { 'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }; };
const json = (req, body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const hash = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
async function allowed(req, env) {
  if (!env.TEAM_CODE || env.TEAM_CODE.length < 20) return false;
  const [a, b] = await Promise.all([hash((req.headers.get('Authorization') || '').replace(/^Bearer /, '')), hash(env.TEAM_CODE)]);
  let d = 0; for (let i = 0; i < 32; i++) d |= a[i] ^ b[i]; return d === 0;
}
export function merge(a, b) {
  if (!a) return b; if (!b) return a;
  const r = Object.assign({}, a), t = Object.assign({}, a._t), bt = b._t || {};
  for (const k in bt) {
    const newer = bt[k] > (t[k] || 0) || (bt[k] === t[k] && JSON.stringify(b[k]) > JSON.stringify(a[k]));
    if (newer) { r[k] = b[k]; t[k] = bt[k]; }
  }
  r._t = t; return r;
}
// A device with its clock set wrong must not win every argument from then on.
function clean(k, r, now) {
  const i = typeof k === 'string' ? k.indexOf('/') : -1, id = i > 0 ? k.slice(i + 1) : '';
  if (!id || k.length > 300 || !TABLES.has(k.slice(0, i)) || !r || typeof r !== 'object' || r.id !== id || !r._t || typeof r._t !== 'object') return null;
  const o = { id }, t = {};
  for (const f of Object.keys(r._t)) { if (f === 'id' || f === '_t' || f === '__proto__') continue; const n = Number(r._t[f]); if (!Number.isFinite(n)) return null; t[f] = Math.min(n, now + SLACK); o[f] = r[f]; }
  o._t = t; return o;
}
async function save(db, changes, now) {
  const want = new Map();
  for (const c of changes) { const r = Array.isArray(c) && clean(c[0], c[1], now); if (r) want.set(c[0], merge(want.get(c[0]), r)); }
  for (let go = 0; go < 6 && want.size; go++) {
    const old = new Map((await db.prepare('SELECT k, seq, body FROM rec WHERE k IN (SELECT value FROM json_each(?1))').bind(JSON.stringify([...want.keys()])).all()).results.map(r => [r.k, r])), rows = [];
    for (const [k, r] of want) { const o = old.get(k), body = JSON.stringify(o ? merge(JSON.parse(o.body), r) : r); if (o && o.body === body) { want.delete(k); continue; } rows.push({ k, body, prev: o ? o.seq : 0 }); }
    if (!rows.length) return;
    // Only replaces the version that was read above. If someone else got in first, go round again.
    const res = await db.batch([
      db.prepare("UPDATE meta SET v = v + 1 WHERE k = 'seq'"),
      db.prepare("INSERT INTO rec (k, seq, prev, body) SELECT json_extract(value, '$.k'), (SELECT v FROM meta WHERE k = 'seq'), json_extract(value, '$.prev'), json_extract(value, '$.body') FROM json_each(?1) WHERE true ON CONFLICT(k) DO UPDATE SET seq = excluded.seq, prev = excluded.prev, body = excluded.body WHERE rec.seq = excluded.prev RETURNING k").bind(JSON.stringify(rows)),
    ]);
    for (const r of res[1].results) want.delete(r.k);
  }
  if (want.size) throw new Error('busy');
}
async function changedSince(db, since) {
  const rows = (await db.prepare('SELECT k, seq, body FROM rec WHERE seq > ?1 ORDER BY seq, k LIMIT ?2').bind(since, PAGE).all()).results;
  let cut = rows.length, more = false;
  // Never split a group that was saved together, or the rest of it would be skipped.
  if (rows.length === PAGE) { more = true; const last = rows[rows.length - 1].seq; if (rows[0].seq !== last) while (rows[cut - 1].seq === last) cut--; }
  let size = 0; for (let i = 0; i < cut; i++) { size += rows[i].body.length; if (size > MAX_PAGE_BYTES && i > 0 && rows[i].seq !== rows[i - 1].seq) { cut = i; more = true; break; } }
  const out = rows.slice(0, cut); return { rows: out.map(r => [r.k, JSON.parse(r.body)]), since: out.length ? out[out.length - 1].seq : since, more };
}
export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/sync') return json(req, { error: 'Not found' }, 404);
    if (!(await allowed(req, env))) return json(req, { error: 'Wrong team code' }, 401);
    const text = await req.text(); if (text.length > MAX_BODY) return json(req, { error: 'Too large' }, 413);
    let b; try { b = JSON.parse(text); } catch (e) { return json(req, { error: 'Bad request' }, 400); }
    if (!b || !Array.isArray(b.changes) || b.changes.length > 200) return json(req, { error: 'Bad request' }, 400);
    try {
      if (!ready) { await env.DB.batch([env.DB.prepare('CREATE TABLE IF NOT EXISTS rec (k TEXT PRIMARY KEY, seq INTEGER NOT NULL, prev INTEGER NOT NULL, body TEXT NOT NULL)'), env.DB.prepare('CREATE INDEX IF NOT EXISTS rec_seq ON rec (seq)'), env.DB.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)'), env.DB.prepare("INSERT OR IGNORE INTO meta VALUES ('seq', 0)")]); ready = true; }
      await save(env.DB, b.changes, Date.now());
      return json(req, await changedSince(env.DB, Math.max(0, Math.floor(Number(b.since)) || 0)));
    } catch (e) { console.error(e); return json(req, { error: 'Try again' }, 503); }
  },
};
