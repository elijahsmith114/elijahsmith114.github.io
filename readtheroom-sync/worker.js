// Read the Room sync: keeps the house's records in a Cloudflare D1 database and merges changes from every device.
// Bindings: DB (a D1 database) and TEAM_CODE (a secret, at least 20 characters).
// merge() must stay the same as merge() in readtheroom/core.js.
const ORIGINS = ['https://elijahsmith114.github.io', 'http://localhost:8770'];
const TABLES = new Set(['settings', 'people', 'days', 'counts', 'bills', 'cash', 'events', 'evcosts', 'inquiries', 'lists', 'ticks', 'guides', 'photos', 'records', 'items', 'menu', 'ideas', 'voices', 'posts', 'dates', 'kpis', 'kpivals', 'stages', 'duties', 'shifts', 'rates', 'log']);
const MAX_BODY = 2 * 1024 * 1024, PAGE = 400, MAX_PAGE_BYTES = 3e6, SLACK = 5 * 60 * 1000;
let ready = null;

const cors = req => { const o = req.headers.get('Origin') || ''; return { 'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }; };
const json = (req, body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const hash = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const same = (a, b) => { let d = 0; for (let i = 0; i < 32; i++) d |= a[i] ^ b[i]; return d === 0; };
const hex = u => [...u].map(b => b.toString(16).padStart(2, '0')).join('');
const row = async (db, k) => { const r = (await db.prepare('SELECT body FROM rec WHERE k = ?1').bind(k).all()).results[0], o = r && JSON.parse(r.body); return o && !o._del ? o : null; };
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
// Works out who is asking. TEAM_CODE is the owners' master key: it may do everything. Everyone else has a link of their own,
// and their role on the team list decides what they can read and change.
async function whoIs(req, env) {
  if (!env.TEAM_CODE || env.TEAM_CODE.length < 20) return null;
  const sent = await hash((req.headers.get('Authorization') || '').replace(/^Bearer /, ''));
  if (same(sent, await hash(env.TEAM_CODE))) return { pid: '', lv: null, boss: true };
  const key = (await env.DB.prepare('SELECT pid FROM keys WHERE h = ?1').bind(hex(sent)).all()).results[0]; if (!key) return null;
  const p = await row(env.DB, 'people/' + key.pid); if (!p) return null; const lv = levelsFor(p); return { pid: key.pid, lv, boss: lv.setup >= 3 };
}
// What this person is allowed to read of one record, or null.
const show = (k, r, lv) => !lv || canSeeTable(lv, k.slice(0, k.indexOf('/'))) ? r : null;
// Checks every field that would really change.
function mayWrite(k, old, neu, lv, pid, now, made) {
  if (!lv) return true; const t = k.slice(0, k.indexOf('/')), diff = Object.keys(neu).filter(f => f !== '_t' && f !== 'id' && JSON.stringify(neu[f]) !== JSON.stringify(old && old[f])), top = most(lv, t), del = RULES[t].find(x => typeof x === 'number') || 3;
  // Only an owner may add an owner, change one, or change anyone's role.
  if (t === 'people' && lv.setup < 3 && ((old && old.role === 'owner') || neu.role === 'owner' || (old && diff.includes('role')))) return !diff.length;
  // Nothing public goes out without an owner's yes, and changing the words afterwards needs a new yes.
  const out = r => !!r && (r.state === 'ok' || r.state === 'posted'); if (t === 'posts' && lv.setup < 3 && out(neu) && (!out(old) || diff.includes('text'))) return !diff.length;
  return diff.every(f => {
    if (f === '_del') return top >= del || (top >= 2 && made > now - 6e5); // undo of something just added
    return top >= (ANYONE_ADDS.includes(t) && (!old || t === 'ticks' || old.by === pid) ? 1 : 2);
  });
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
async function save(db, changes, now, me) {
  const want = new Map(), denied = [];
  for (const c of changes) { const r = Array.isArray(c) && clean(c[0], c[1], now); if (r) want.set(c[0], merge(want.get(c[0]), r)); }
  for (let go = 0; go < 6 && want.size; go++) {
    const old = new Map((await db.prepare('SELECT k, seq, body, made FROM rec WHERE k IN (SELECT value FROM json_each(?1))').bind(JSON.stringify([...want.keys()])).all()).results.map(r => [r.k, r])), rows = [];
    for (const [k, r] of want) { const o = old.get(k), was = o ? JSON.parse(o.body) : null, neu = was ? merge(was, r) : r, body = JSON.stringify(neu); if (!mayWrite(k, was, neu, me.lv, me.pid, now, o ? o.made : now)) { want.delete(k); denied.push([k, was && show(k, was, me.lv)]); continue; } if (o && o.body === body) { want.delete(k); continue; } rows.push({ k, body, prev: o ? o.seq : 0, made: now }); }
    if (!rows.length) return denied;
    // Only replaces the version that was read above. If someone else got in first, go round again.
    const res = await db.batch([
      db.prepare("UPDATE meta SET v = v + 1 WHERE k = 'seq'"),
      db.prepare("INSERT INTO rec (k, seq, prev, body, made) SELECT json_extract(value, '$.k'), (SELECT v FROM meta WHERE k = 'seq'), json_extract(value, '$.prev'), json_extract(value, '$.body'), json_extract(value, '$.made') FROM json_each(?1) WHERE true ON CONFLICT(k) DO UPDATE SET seq = excluded.seq, prev = excluded.prev, body = excluded.body WHERE rec.seq = excluded.prev RETURNING k").bind(JSON.stringify(rows)),
    ]);
    for (const r of res[1].results) want.delete(r.k);
  }
  if (want.size) throw new Error('busy'); return denied;
}
async function changedSince(db, since, lv) {
  const rows = (await db.prepare('SELECT k, seq, body FROM rec WHERE seq > ?1 ORDER BY seq, k LIMIT ?2').bind(since, PAGE).all()).results;
  let cut = rows.length, more = false;
  // Never split a group that was saved together, or the rest of it would be skipped.
  if (rows.length === PAGE) { more = true; const last = rows[rows.length - 1].seq; if (rows[0].seq !== last) while (rows[cut - 1].seq === last) cut--; }
  let size = 0; for (let i = 0; i < cut; i++) { size += rows[i].body.length; if (size > MAX_PAGE_BYTES && i > 0 && rows[i].seq !== rows[i - 1].seq) { cut = i; more = true; break; } }
  const out = rows.slice(0, cut); return { rows: out.map(r => [r.k, show(r.k, JSON.parse(r.body), lv)]).filter(r => r[1]), since: out.length ? out[out.length - 1].seq : since, more };
}
async function start(env) {
  if (ready === env.DB) return;
  await env.DB.batch([env.DB.prepare('CREATE TABLE IF NOT EXISTS rec (k TEXT PRIMARY KEY, seq INTEGER NOT NULL, prev INTEGER NOT NULL, body TEXT NOT NULL, made INTEGER NOT NULL DEFAULT 0)'), env.DB.prepare('CREATE INDEX IF NOT EXISTS rec_seq ON rec (seq)'), env.DB.prepare('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)'), env.DB.prepare('CREATE TABLE IF NOT EXISTS keys (h TEXT PRIMARY KEY, pid TEXT NOT NULL, made INTEGER NOT NULL)'), env.DB.prepare("INSERT OR IGNORE INTO meta VALUES ('seq', 0)")]);
  ready = env.DB;
}
export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    const path = new URL(req.url).pathname; if (req.method !== 'POST' || !['/sync', '/key', '/keys', '/unkey'].includes(path)) return json(req, { error: 'Not found' }, 404);
    try {
      if (env.DB) await start(env); const me = await whoIs(req, env);
      if (!me) return json(req, { error: 'This device is not signed in to the team. Ask an owner or the manager for a new link.' }, 401);
      const text = await req.text(); if (text.length > MAX_BODY) return json(req, { error: 'Too large' }, 413);
      let b; try { b = JSON.parse(text); } catch (e) { return json(req, { error: 'Bad request' }, 400); } if (!b || typeof b !== 'object') return json(req, { error: 'Bad request' }, 400);
      if (path !== '/sync') { // links for each person: only an owner
        if (!me.boss) return json(req, { error: 'Only an owner can do that.' }, 403); if (path === '/keys') return json(req, { keys: (await env.DB.prepare('SELECT pid, made FROM keys ORDER BY made').bind().all()).results });
        if (typeof b.pid !== 'string' || !b.pid || b.pid.length > 200) return json(req, { error: 'Bad request' }, 400);
        if (path === '/unkey') { await env.DB.batch([env.DB.prepare('DELETE FROM keys WHERE pid = ?1').bind(b.pid)]); return json(req, { ok: true }); }
        if (!(await row(env.DB, 'people/' + b.pid))) return json(req, { error: 'That person is not on the team list yet. Wait for sync and try again.' }, 404);
        const code = hex(crypto.getRandomValues(new Uint8Array(24))); await env.DB.batch([env.DB.prepare('INSERT INTO keys (h, pid, made) VALUES (?1, ?2, ?3)').bind(hex(await hash(code)), b.pid, Date.now())]); return json(req, { code });
      }
      if (!Array.isArray(b.changes) || b.changes.length > 200) return json(req, { error: 'Bad request' }, 400);
      const denied = await save(env.DB, b.changes, Date.now(), me), now = await whoIs(req, env); if (!now) return json(req, { error: 'Your access changed. Ask the owner.' }, 401); // their own save may have changed their role
      return json(req, { ...(await changedSince(env.DB, Math.max(0, Math.floor(Number(b.since)) || 0), now.lv)), denied, who: now.pid, may: now.lv ? JSON.stringify(now.lv) : '' });
    } catch (e) { console.error(e); return json(req, { error: 'Try again' }, 503); }
  },
};
