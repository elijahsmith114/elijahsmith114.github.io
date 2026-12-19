// Kinfold sync: stores one family's records in Workers KV and sends phone notifications.
// Paste this whole file into a Cloudflare Worker, bind a KV namespace named KINFOLD,
// and add a Cron Trigger that runs every minute (* * * * *) so reminders go out on time.
// Each family is identified by a private sync code that Kinfold creates; the code
// is never stored, only a SHA-256 hash of it is used as the storage key.

const ORIGINS = ['https://elijahsmith114.github.io', 'http://localhost:8766'];
const MAX = 20 * 1024 * 1024; // 20 MB per family
const VAPID_SUB = 'https://elijahsmith114.github.io/kinfold/';

function cors(req) {
  const o = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
const json = (req, body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function keyFor(code) {
  return 'fam:' + hex(await crypto.subtle.digest('SHA-256', enc.encode('kinfold:' + code)));
}

/* ---------- base64url and bytes ---------- */
const b64u = buf => { let s = ''; new Uint8Array(buf).forEach(c => (s += String.fromCharCode(c))); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const cat = (...a) => { const n = a.reduce((x, y) => x + y.length, 0), o = new Uint8Array(n); let i = 0; a.forEach(x => { o.set(x, i); i += x.length; }); return o; };
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

/* ---------- VAPID keys: made once by the Worker and kept in KV ---------- */
async function vapid(env) {
  let v = await env.KINFOLD.get('vapid', 'json');
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    v = { priv: await crypto.subtle.exportKey('jwk', kp.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)) };
    await env.KINFOLD.put('vapid', JSON.stringify(v));
  }
  return v;
}
async function vapidAuth(env, endpoint) {
  const v = await vapid(env), aud = new URL(endpoint).origin;
  const h = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const c = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: VAPID_SUB })));
  const k = await crypto.subtle.importKey('jwk', v.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc.encode(h + '.' + c));
  return `vapid t=${h}.${c}.${b64u(sig)}, k=${v.pub}`;
}

/* ---------- Web Push payload encryption (RFC 8291, aes128gcm) ---------- */
async function encryptPayload(sub, text) {
  const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac(auth, shared);
  const ikm = await hmac(prkKey, cat(enc.encode('WebPush: info\0'), uaPub, asPub, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}
async function sendPush(env, sub, msg) {
  const body = await encryptPayload(sub, JSON.stringify(msg));
  const r = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidAuth(env, sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '3600', Urgency: 'high' },
    body,
  });
  return r.status; // 201 ok; 404/410 means the phone dropped this subscription
}

/* ---------- per-family push record: { devs: { id: { sub, who, rem:[{at,msg}], at } } } ---------- */
const pushKey = fam => 'push:' + fam.slice(4);
async function addToIndex(env, pk) {
  const idx = (await env.KINFOLD.get('push:index', 'json')) || [];
  if (!idx.includes(pk)) { idx.push(pk); await env.KINFOLD.put('push:index', JSON.stringify(idx)); }
}
const cleanMsg = m => ({ title: String(m.title || 'Kinfold').slice(0, 120), body: String(m.body || '').slice(0, 400), tag: String(m.tag || '').slice(0, 120), data: m.data && typeof m.data === 'object' ? m.data : {} });

async function handlePush(req, env, fam, path) {
  const pk = pushKey(fam);
  if (path === '/v1/push/key' && req.method === 'GET') return json(req, { key: (await vapid(env)).pub });
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);
  let b; try { b = await req.json(); } catch { return json(req, { error: 'bad_json' }, 400); }
  const rec = (await env.KINFOLD.get(pk, 'json')) || { devs: {} };

  if (path === '/v1/push/sub') {
    // A device registers (or refreshes) its subscription, who it belongs to, and its upcoming reminders.
    if (!b.dev || !/^[a-z0-9-]{8,64}$/i.test(b.dev)) return json(req, { error: 'bad_dev' }, 400);
    if (b.sub === null) { delete rec.devs[b.dev]; await env.KINFOLD.put(pk, JSON.stringify(rec)); return json(req, { ok: true }); }
    const prev = rec.devs[b.dev] || {};
    const sub = b.sub && b.sub.endpoint && /^https:\/\//.test(b.sub.endpoint) && b.sub.keys ? { endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth } } : prev.sub;
    if (!sub) return json(req, { error: 'bad_sub' }, 400);
    const extra = (prev.rem || []).filter(r => r.extra);
    const rem = Array.isArray(b.rem) ? b.rem.slice(0, 200).filter(r => r && +r.at > Date.now() - 600000).map(r => ({ at: +r.at, msg: cleanMsg(r.msg || {}) })) : (prev.rem || []).filter(r => !r.extra);
    rec.devs[b.dev] = { sub, who: String(b.who || ''), rem: rem.concat(extra), at: Date.now() };
    await env.KINFOLD.put(pk, JSON.stringify(rec));
    await addToIndex(env, pk);
    return json(req, { ok: true, devices: Object.keys(rec.devs).length });
  }

  if (path === '/v1/push/send') {
    // Send to the family's devices now (or after a delay): by person, by device, or everyone.
    const to = Array.isArray(b.to) ? b.to.map(String) : null, devs = Array.isArray(b.devs) ? b.devs.map(String) : null;
    const msg = cleanMsg(b.msg || {}), delay = Math.max(0, Math.min(3600, +b.delay || 0));
    const targets = Object.entries(rec.devs).filter(([id, d]) => id !== b.except && (devs ? devs.includes(id) : to ? to.includes(d.who) || to.includes('*') : true));
    if (delay) {
      targets.forEach(([, d]) => { d.rem = d.rem || []; d.rem.push({ at: Date.now() + delay * 1000, msg, extra: 1 }); });
      await env.KINFOLD.put(pk, JSON.stringify(rec));
      return json(req, { ok: true, queued: targets.length });
    }
    let sent = 0, gone = 0;
    for (const [id, d] of targets) {
      try { const s = await sendPush(env, d.sub, msg); if (s === 404 || s === 410) { delete rec.devs[id]; gone++; } else if (s < 300) sent++; } catch (e) {}
    }
    if (gone) await env.KINFOLD.put(pk, JSON.stringify(rec));
    return json(req, { ok: true, sent, targets: targets.length });
  }
  return json(req, { error: 'not_found' }, 404);
}

/* ---------- every minute: send reminders that are due ---------- */
async function runDue(env) {
  const idx = (await env.KINFOLD.get('push:index', 'json')) || [];
  const now = Date.now();
  for (const pk of idx) {
    const rec = await env.KINFOLD.get(pk, 'json');
    if (!rec || !rec.devs) continue;
    let changed = false;
    for (const [id, d] of Object.entries(rec.devs)) {
      const due = (d.rem || []).filter(r => r.at <= now + 20000), keep = (d.rem || []).filter(r => r.at > now + 20000);
      if (!due.length) continue;
      changed = true; d.rem = keep;
      for (const r of due) {
        if (r.at < now - 15 * 60000) continue; // too late to be useful
        try { const s = await sendPush(env, d.sub, r.msg); if (s === 404 || s === 410) { delete rec.devs[id]; break; } } catch (e) {}
      }
    }
    if (changed) await env.KINFOLD.put(pk, JSON.stringify(rec));
  }
}


/* ---------- Inbox: receipts read elsewhere (a scheduled Claude task) wait here until a family phone takes them ----------
   POST /v1/inbox {items:[...], cursor?}  adds items; an id already waiting or already taken is skipped
   GET  /v1/inbox                          the waiting items and the sender's cursor
   POST /v1/inbox/ack {ids:[...]}          a phone took (or dismissed) these; they won't come back */
const IB_MAX_ITEMS = 1500, IB_MAX_BODY = 1024 * 1024, IB_KEEP_DONE = 400 * 86400e3;
const ibClean = (v, n) => (typeof v === 'string' ? v.slice(0, n) : typeof v === 'number' && isFinite(v) ? v : v === null || v === undefined ? null : undefined);
function ibItem(x) {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id.trim() || x.id.length > 200) return null;
  if (typeof x.n !== 'string' || !x.n.trim()) return null;
  const o = {};
  for (const [k, n] of Object.entries({ id: 200, src: 30, kind: 20, order: 60, date: 10, status: 20, store: 60, n: 120, brand: 60, model: 60, product: 120, size: 30, cat: 40, room: 60 })) { const v = ibClean(x[k], n); if (v !== undefined && v !== null) o[k] = v; }
  for (const k of ['qty', 'price', 'total', 'warrantyMonths']) if (typeof x[k] === 'number' && isFinite(x[k])) o[k] = x[k];
  if (x.clothing && typeof x.clothing === 'object') { const c = {}; for (const k of ['type', 'color', 'size', 'season']) if (typeof x.clothing[k] === 'string') c[k] = x.clothing[k].slice(0, 30); if (typeof x.clothing.dressy === 'number') c.dressy = x.clothing.dressy; o.clothing = c; }
  return o;
}
async function handleInbox(req, env, fam, path) {
  const ik = fam + ':inbox';
  const box = (await env.KINFOLD.get(ik, 'json')) || { items: [], done: {}, cursor: null };
  if (req.method === 'GET' && path === '/v1/inbox') return json(req, { items: box.items, cursor: box.cursor, at: box.at || 0 });
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);
  const text = await req.text();
  if (text.length > IB_MAX_BODY) return json(req, { error: 'too_large' }, 413);
  let b; try { b = JSON.parse(text); } catch { return json(req, { error: 'bad_json' }, 400); }
  const now = Date.now();
  for (const [id, t] of Object.entries(box.done)) if (now - t > IB_KEEP_DONE) delete box.done[id];
  if (path === '/v1/inbox/ack') {
    const ids = Array.isArray(b && b.ids) ? b.ids.filter(x => typeof x === 'string').slice(0, 2000) : [];
    const set = new Set(ids);
    box.items = box.items.filter(x => !set.has(x.id));
    ids.forEach(id => (box.done[id] = now));
    await env.KINFOLD.put(ik, JSON.stringify(box));
    return json(req, { ok: true, left: box.items.length });
  }
  if (path !== '/v1/inbox') return json(req, { error: 'not_found' }, 404);
  if (!b || !Array.isArray(b.items)) return json(req, { error: 'bad_body' }, 400);
  const have = new Set(box.items.map(x => x.id));
  let added = 0, skipped = 0, bad = 0;
  for (const raw of b.items.slice(0, 1000)) {
    const it = ibItem(raw);
    if (!it) { bad++; continue; }
    if (have.has(it.id) || box.done[it.id]) { skipped++; continue; }
    if (box.items.length >= IB_MAX_ITEMS) { bad++; continue; }
    it.at = now; box.items.push(it); have.add(it.id); added++;
  }
  if (b.cursor && typeof b.cursor === 'object') { const c = JSON.stringify(b.cursor); if (c.length < 4000) box.cursor = b.cursor; }
  box.at = now;
  await env.KINFOLD.put(ik, JSON.stringify(box));
  return json(req, { ok: true, added, skipped, bad, waiting: box.items.length });
}

/* ---------- Ideas: outing and date-night options found by a scheduled Claude task ----------
   POST /v1/ideas/brief {brief}   a phone leaves its preferences and open dates (no names or addresses)
   POST /v1/ideas {items:[...]}   the task adds options; an id already waiting or already taken is skipped
   GET  /v1/ideas                 the waiting options and the latest brief
   POST /v1/ideas/ack {ids:[...]} a phone took (or dismissed) these; they won't come back */
const ID_MAX_ITEMS = 300, ID_KEEP_DONE = 120 * 86400e3, ID_MAX_BRIEF = 16 * 1024;
function ideaItem(x) {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id.trim() || x.id.length > 200) return null;
  if (typeof x.n !== 'string' || !x.n.trim()) return null;
  const o = {};
  for (const [k, n] of Object.entries({ id: 200, help: 60, n: 140, kind: 20, aud: 10, venue: 100, area: 60, date: 10, end: 10, time: 5, until: 5, price: 60, url: 400, src: 80, why: 300, book: 200 })) { const v = ibClean(x[k], n); if (typeof v === 'string' && v.trim()) o[k] = v.trim(); }
  if (o.url && !/^https:\/\//.test(o.url)) delete o.url;
  if (Array.isArray(x.cats)) o.cats = x.cats.filter(c => typeof c === 'string').slice(0, 6).map(c => c.slice(0, 24));
  for (const k of ['cost', 'mins', 'miles']) if (typeof x[k] === 'number' && isFinite(x[k]) && x[k] >= 0) o[k] = x[k];
  if (typeof x.kids === 'boolean') o.kids = x.kids;
  return o;
}
async function handleIdeas(req, env, fam, path) {
  const ik = fam + ':ideas';
  const box = (await env.KINFOLD.get(ik, 'json')) || { items: [], done: {}, brief: null };
  const today = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  box.items = box.items.filter(x => !x.date || (x.end || x.date) >= today);
  if (req.method === 'GET' && path === '/v1/ideas') return json(req, { items: box.items, brief: box.brief, briefAt: box.briefAt || 0, at: box.at || 0 });
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);
  const text = await req.text();
  if (text.length > IB_MAX_BODY) return json(req, { error: 'too_large' }, 413);
  let b; try { b = JSON.parse(text); } catch { return json(req, { error: 'bad_json' }, 400); }
  const now = Date.now();
  for (const [id, t] of Object.entries(box.done)) if (now - t > ID_KEEP_DONE) delete box.done[id];
  if (path === '/v1/ideas/brief') {
    const t = JSON.stringify(b && b.brief);
    if (!b || !b.brief || typeof b.brief !== 'object' || t.length > ID_MAX_BRIEF) return json(req, { error: 'bad_body' }, 400);
    box.brief = b.brief; box.briefAt = now;
    await env.KINFOLD.put(ik, JSON.stringify(box));
    return json(req, { ok: true });
  }
  if (path === '/v1/ideas/ack') {
    const ids = Array.isArray(b && b.ids) ? b.ids.filter(x => typeof x === 'string').slice(0, 1000) : [];
    const set = new Set(ids);
    box.items = box.items.filter(x => !set.has(x.id));
    ids.forEach(id => (box.done[id] = now));
    await env.KINFOLD.put(ik, JSON.stringify(box));
    return json(req, { ok: true, left: box.items.length });
  }
  if (path !== '/v1/ideas') return json(req, { error: 'not_found' }, 404);
  if (!b || !Array.isArray(b.items)) return json(req, { error: 'bad_body' }, 400);
  const have = new Set(box.items.map(x => x.id));
  let added = 0, skipped = 0, bad = 0;
  for (const raw of b.items.slice(0, 200)) {
    const it = ideaItem(raw);
    if (!it) { bad++; continue; }
    if (have.has(it.id) || box.done[it.id]) { skipped++; continue; }
    if (box.items.length >= ID_MAX_ITEMS) { bad++; continue; }
    it.at = now; box.items.push(it); have.add(it.id); added++;
  }
  box.at = now;
  await env.KINFOLD.put(ik, JSON.stringify(box));
  return json(req, { ok: true, added, skipped, bad, waiting: box.items.length });
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    const url = new URL(req.url);
    if (url.pathname === '/') return json(req, { ok: true, app: 'kinfold-sync', push: true, inbox: true, ideas: true });
    if (!env.KINFOLD) return json(req, { error: 'kv_not_bound' }, 500);
    if (url.pathname !== '/v1/data' && !url.pathname.startsWith('/v1/push/') && !url.pathname.startsWith('/v1/inbox') && !url.pathname.startsWith('/v1/ideas')) return json(req, { error: 'not_found' }, 404);

    const code = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!/^[A-Za-z0-9-]{24,128}$/.test(code)) return json(req, { error: 'bad_code' }, 401);
    const key = await keyFor(code);
    if (url.pathname.startsWith('/v1/push/')) return handlePush(req, env, key, url.pathname);
    if (url.pathname.startsWith('/v1/inbox')) return handleInbox(req, env, key, url.pathname);
    if (url.pathname.startsWith('/v1/ideas')) return handleIdeas(req, env, key, url.pathname);

    if (req.method === 'GET') {
      const cur = await env.KINFOLD.get(key, 'json');
      return json(req, cur || { rev: 0, at: 0, data: null });
    }
    if (req.method === 'PUT') {
      const text = await req.text();
      if (text.length > MAX) return json(req, { error: 'too_large' }, 413);
      let body;
      try { body = JSON.parse(text); } catch { return json(req, { error: 'bad_json' }, 400); }
      if (!body || typeof body.data !== 'object' || typeof body.rev !== 'number') return json(req, { error: 'bad_body' }, 400);
      const cur = (await env.KINFOLD.get(key, 'json')) || { rev: 0, at: 0, data: null };
      // Only accept a save made on top of the latest version; otherwise send the latest back to merge.
      if (body.rev !== cur.rev) return json(req, { error: 'conflict', ...cur }, 409);
      const next = { rev: cur.rev + 1, at: Date.now(), data: body.data };
      await env.KINFOLD.put(key, JSON.stringify(next));
      return json(req, { rev: next.rev, at: next.at });
    }
    return json(req, { error: 'method' }, 405);
  },
  async scheduled(event, env, ctx) {
    if (env.KINFOLD) ctx.waitUntil(runDue(env));
  },
};
