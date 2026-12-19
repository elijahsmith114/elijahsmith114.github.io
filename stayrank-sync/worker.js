// StayRank sync: stores each shared trip in Workers KV so everyone with the trip link sees the same stays, votes, rooms and costs.
// Deploy: create a Cloudflare Worker named "stayrank-sync", paste this whole file, and bind a KV namespace
// to it under the variable name STAYRANK (Settings → Bindings → KV namespace). No secrets or cron are needed.
// Each trip is identified by a private trip code that StayRank creates; the code is never stored,
// only a SHA-256 hash of it is used as the storage key.

const ORIGINS = ['https://elijahsmith114.github.io', 'http://localhost:8766'];
const MAX = 5 * 1024 * 1024; // 5 MB per trip

function cors(req) {
  const o = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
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
  return 'trip:' + hex(await crypto.subtle.digest('SHA-256', enc.encode('stayrank:' + code)));
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    const url = new URL(req.url);
    if (url.pathname === '/') return json(req, { ok: true, app: 'stayrank-sync' });
    if (!env.STAYRANK) return json(req, { error: 'kv_not_bound' }, 500);
    if (url.pathname !== '/v1/trip') return json(req, { error: 'not_found' }, 404);

    const code = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!/^[A-Za-z0-9-]{24,128}$/.test(code)) return json(req, { error: 'bad_code' }, 401);
    const key = await keyFor(code);

    if (req.method === 'GET') {
      const cur = await env.STAYRANK.get(key, 'json');
      return json(req, cur || { rev: 0, at: 0, data: null });
    }
    if (req.method === 'PUT') {
      const text = await req.text();
      if (text.length > MAX) return json(req, { error: 'too_large' }, 413);
      let body;
      try { body = JSON.parse(text); } catch { return json(req, { error: 'bad_json' }, 400); }
      if (!body || typeof body.data !== 'object' || body.data === null || typeof body.rev !== 'number') return json(req, { error: 'bad_body' }, 400);
      const cur = (await env.STAYRANK.get(key, 'json')) || { rev: 0, at: 0, data: null };
      // Only accept a save made on top of the latest version; otherwise send the latest back so the app can merge.
      if (body.rev !== cur.rev) return json(req, { error: 'conflict', ...cur }, 409);
      const next = { rev: cur.rev + 1, at: Date.now(), data: body.data };
      // Trips nobody has touched for a year are cleaned up automatically.
      await env.STAYRANK.put(key, JSON.stringify(next), { expirationTtl: 365 * 24 * 3600 });
      return json(req, { rev: next.rev, at: next.at });
    }
    return json(req, { error: 'method' }, 405);
  },
};
