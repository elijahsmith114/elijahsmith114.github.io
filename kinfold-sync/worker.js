// Kinfold sync: stores one family's records in Workers KV.
// Paste this whole file into a Cloudflare Worker and bind a KV namespace named KINFOLD.
// Each family is identified by a private sync code that Kinfold creates; the code
// is never stored, only a SHA-256 hash of it is used as the storage key.

const ORIGINS = ['https://elijahsmith114.github.io', 'http://localhost:8766'];
const MAX = 20 * 1024 * 1024; // 20 MB per family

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

async function keyFor(code) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('kinfold:' + code));
  return 'fam:' + [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    const url = new URL(req.url);
    if (url.pathname === '/' ) return json(req, { ok: true, app: 'kinfold-sync' });
    if (url.pathname !== '/v1/data') return json(req, { error: 'not_found' }, 404);
    if (!env.KINFOLD) return json(req, { error: 'kv_not_bound' }, 500);

    const code = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!/^[A-Za-z0-9-]{24,128}$/.test(code)) return json(req, { error: 'bad_code' }, 401);
    const key = await keyFor(code);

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
};
