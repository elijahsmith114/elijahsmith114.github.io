// StayRank sync: stores each shared trip in Workers KV so everyone with the trip link sees the same stays, votes, rooms and costs.
// Deploy: create a Cloudflare Worker named "stayrank-sync", paste this whole file, and bind a KV namespace
// to it under the variable name STAYRANK (Settings → Bindings → KV namespace). No secrets or cron are needed.
// Each trip is identified by a private trip code that StayRank creates; the code is never stored,
// only a SHA-256 hash of it is used as the storage key.
// It also looks up listing details (GET /v1/import?url=…) so pasting an Airbnb, VRBO or Booking.com link fills
// in the stay. Optional: add a secret named FIRECRAWL_API_KEY to fall back to Firecrawl when a site blocks the lookup.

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


/* ---------- listing lookup: fetch the page on the server and pull out the details ---------- */
const LISTING_HOSTS = /(^|\.)(airbnb\.[a-z.]+|vrbo\.com|homeaway\.[a-z.]+|booking\.com|expedia\.[a-z.]+|hotels\.com|evolve\.com|vacasa\.com|hipcamp\.com|furnishedfinder\.com|sonder\.com)$/i;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const decode = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
function meta(html, name) {
  const re = new RegExp('<meta[^>]+(?:property|name)=["\']' + name + '["\'][^>]*>', 'i'); const tag = (html.match(re) || [])[0];
  return tag ? decode((tag.match(/content=["']([^"']*)["']/i) || [])[1]) : '';
}
// walk Airbnb's embedded page data and collect what a person would read on the listing
function walk(root) {
  const out = { lines: [], amenities: [], missing: [], rooms: [], photos: [], superhost: false };
  const seen = new Set(); const push = s => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s && s.length < 400 && !seen.has(s)) { seen.add(s); out.lines.push(s); } };
  const visit = (o, depth, key) => {
    if (!o || depth > 40 || out.lines.length > 4000) return;
    if (Array.isArray(o)) { o.forEach(x => visit(x, depth + 1, key)); return; }
    if (typeof o !== 'object') return;
    if (o.sharingConfig && typeof o.sharingConfig === 'object') out.sharing = o.sharingConfig;
    if (o.listingLat != null && out.lat == null) { out.lat = o.listingLat; out.lng = o.listingLng; }
    if (o.isSuperhost === true) out.superhost = true;
    if (typeof o.personCapacity === 'number' && !out.capacity) out.capacity = o.personCapacity;
    // "Where you'll sleep": stops like { name: "Bedroom 1", description: { descriptions: [{ text: "1 king bed" }] } }
    if (o.sleepingArrangements && Array.isArray(o.sleepingArrangements.stops) && !out.rooms.length) o.sleepingArrangements.stops.forEach(st => { const d = ((st.description || {}).descriptions || []).map(x => x && x.text).filter(Boolean).join(', '); if (st.name) out.rooms.push({ name: st.name, beds: d }); });
    if (Array.isArray(o.arrangementDetails)) o.arrangementDetails.forEach(a => a && a.title && out.rooms.push({ name: a.title, beds: a.subtitle || '' }));
    if (Array.isArray(o.seeAllAmenitiesGroups)) o.seeAllAmenitiesGroups.forEach(g => (g.amenities || []).forEach(a => { if (a && a.title) (a.available === false || /not included|unavailable/i.test(g.title || '') ? out.missing : out.amenities).push(a.title); }));
    if (typeof o.baseUrl === 'string' && /muscache|airbnb/.test(o.baseUrl) && out.photos.length < 5) out.photos.push(o.baseUrl);
    if (typeof o.description === 'string' && typeof o.priceString === 'string') push(o.description + ' ' + o.priceString);
    if (o.primaryLine && typeof o.primaryLine === 'object' && (o.primaryLine.price || o.primaryLine.discountedPrice)) push([o.primaryLine.discountedPrice || o.primaryLine.price, o.primaryLine.qualifier].filter(Boolean).join(' '));
    for (const k of ['title', 'subtitle', 'listingTitle', 'name', 'text', 'accessibilityLabel', 'qualifier', 'body', 'html', 'localizedString']) if (typeof o[k] === 'string' && !/^https?:/.test(o[k])) push(o[k].replace(/<[^>]+>/g, ' '));
    if (Array.isArray(o.items) && o.items.every(x => typeof x === 'string')) o.items.forEach(push);
    for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') visit(v, depth + 1, k);
  };
  visit(root, 0, '');
  return out;
}
function ldjson(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) { try { const j = JSON.parse(m[1]); (Array.isArray(j) ? j : j['@graph'] || [j]).forEach(x => out.push(x)); } catch { } }
  return out;
}
function extract(html, url) {
  const f = {}; const lines = [];
  const ogTitle = meta(html, 'og:title'), ogDesc = meta(html, 'og:description'), ogImg = meta(html, 'og:image');
  if (ogImg) f.photo = ogImg;
  // Airbnb's og:title reads like "Cabin in Blue Ridge · ★4.93 · 3 bedrooms · 5 beds · 2 baths"
  if (ogTitle) lines.push(...ogTitle.split(/\s+·\s+/));
  if (ogDesc) lines.push(ogDesc);
  for (const m of html.matchAll(/<script[^>]+id=["'](data-deferred-state[^"']*|data-state|__NEXT_DATA__)["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[2]); } catch { continue; }
    const w = walk(j);
    if (w.sharing) { const sc = w.sharing; if (sc.title) f.title = sc.title; if (sc.location) f.location = sc.location; if (sc.propertyType) f.type = sc.propertyType; if (sc.personCapacity) f.maxGuests = sc.personCapacity; if (sc.starRating) f.rating = sc.starRating; if (sc.reviewCount) f.reviews = sc.reviewCount; if (sc.imageUrl && !f.photo) f.photo = sc.imageUrl; }
    if (w.lat != null) { f.lat = w.lat; f.lng = w.lng; }
    if (w.superhost) f.superhost = true;
    if (w.capacity && !f.maxGuests) f.maxGuests = w.capacity;
    if (w.rooms.length) f.rooms = w.rooms;
    if (w.amenities.length) f.amenities = [...new Set(w.amenities)];
    if (w.missing.length) f.missingAmenities = [...new Set(w.missing)];
    if (w.photos.length && !f.photo) f.photo = w.photos[0];
    lines.push(...w.lines);
  }
  for (const x of ldjson(html)) {
    if (!x || typeof x !== 'object') continue;
    if (x.name && !f.title && /Lodging|Rental|Hotel|House|Apartment|Product|Accommodation|Place/i.test(String(x['@type']))) f.title = x.name;
    const a = x.address || {}; if (a.addressLocality && !f.city) { f.city = a.addressLocality; f.state = a.addressRegion || ''; }
    const r = x.aggregateRating; if (r && r.ratingValue && !f.rating) { f.rating = +r.ratingValue > 5 ? +r.ratingValue / 2 : +r.ratingValue; f.reviews = +(r.reviewCount || r.ratingCount) || undefined; }
    if (x.image && !f.photo) f.photo = Array.isArray(x.image) ? (x.image[0].url || x.image[0]) : (x.image.url || x.image);
    if (x.numberOfBedrooms) f.bedrooms = +x.numberOfBedrooms; else if (x.numberOfRooms && !f.bedrooms) f.bedrooms = +x.numberOfRooms;
    if (x.numberOfBathroomsTotal) f.baths = +x.numberOfBathroomsTotal;
    if (x.occupancy && x.occupancy.maxValue) f.maxGuests = +x.occupancy.maxValue;
    if (Array.isArray(x.amenityFeature)) f.amenities = [...new Set((f.amenities || []).concat(x.amenityFeature.filter(y => y && y.value !== false).map(y => y.name).filter(Boolean)))];
    if (x.description) lines.push(String(x.description).slice(0, 1500));
  }
  if (!f.title) { const t = (html.match(/<title>([^<]*)<\/title>/i) || [])[1]; if (t) f.title = decode(t).replace(/\s*[-|]\s*(Airbnb|Vrbo|Booking\.com|Expedia).*$/i, '').trim(); }
  return { fields: f, text: lines.join('\n') };
}
async function firecrawl(env, url) {
  const r = await fetch('https://api.firecrawl.dev/v1/scrape', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.FIRECRAWL_API_KEY }, body: JSON.stringify({ url, formats: ['markdown', 'rawHtml'], onlyMainContent: false, waitFor: 2500, timeout: 45000 }) });
  if (!r.ok) return null;
  const j = await r.json(); return j && j.data ? j.data : null;
}
async function handleImport(req, env, url) {
  let target;
  try { target = new URL(url.searchParams.get('url') || ''); } catch { return json(req, { error: 'bad_url' }, 400); }
  if (!/^https?:$/.test(target.protocol) || !LISTING_HOSTS.test(target.hostname)) return json(req, { error: 'unsupported_site' }, 400);
  // ask for the trip's dates and group size so the page includes the real price breakdown
  const ci = url.searchParams.get('check_in'), co = url.searchParams.get('check_out'), guests = url.searchParams.get('guests');
  if (/airbnb\./i.test(target.hostname)) {
    ['unique_share_id', 'viralityEntryPoint', 's', 'source_impression_id', 'previous_page_section_name'].forEach(k => target.searchParams.delete(k));
    if (ci && co) { target.searchParams.set('check_in', ci); target.searchParams.set('check_out', co); }
    if (guests) target.searchParams.set('adults', String(Math.min(16, +guests || 1)));
  }
  let result = { fields: {}, text: '' }, status = 0, via = 'direct';
  try {
    const r = await fetch(target.toString(), { headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' }, redirect: 'follow', cf: { cacheTtl: 600 } });
    status = r.status;
    if (r.ok) result = extract(await r.text(), target);
  } catch { }
  const thin = !result.fields.title || !/bedroom|guest|bed\b/i.test(result.text);
  const noPrice = !/\$\s?[\d,]+(?:\.\d\d)?\s*(?:USD\s*)?(?:total|night|\/\s*night)|nights?\s*[x×]\s*\$/i.test(result.text);
  // Firecrawl renders the page like a browser, so it also picks up the price Airbnb loads afterwards
  if ((thin || (noPrice && ci && co)) && env.FIRECRAWL_API_KEY) {
    try {
      const d = await firecrawl(env, target.toString());
      if (d) { const e = d.rawHtml ? extract(d.rawHtml, target) : { fields: {}, text: '' }; result = { fields: Object.assign({}, e.fields, result.fields), text: [result.text, e.text, d.markdown || ''].join('\n').slice(0, 200000) }; via = 'firecrawl'; }
    } catch { }
  }
  const found = Object.keys(result.fields).length + (result.text ? 1 : 0);
  if (!found) return json(req, { error: 'blocked', status, url: target.toString() }, 502);
  return json(req, { ok: true, via, url: target.toString(), fields: result.fields, text: result.text.slice(0, 200000) });
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    const url = new URL(req.url);
    if (url.pathname === '/') return json(req, { ok: true, app: 'stayrank-sync', import: true, firecrawl: !!env.FIRECRAWL_API_KEY });
    if (url.pathname === '/v1/import' && req.method === 'GET') return handleImport(req, env, url);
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
