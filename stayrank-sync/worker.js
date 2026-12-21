// StayRank sync: stores each shared trip in Workers KV so everyone with the trip link sees the same stays, votes, rooms and costs.
// Deploy: the GitHub workflow .github/workflows/stayrank-sync.yml deploys it (see README). By hand: create a Worker named "stayrank-sync", paste this file, and bind a KV namespace
// to it under the variable name STAYRANK (Settings → Bindings → KV namespace). No secrets or cron are needed.
// Each trip is identified by a private trip code that StayRank creates; the code is never stored,
// only a SHA-256 hash of it is used as the storage key.
// It also looks up listing details (GET /v1/import?url=…) so pasting an Airbnb, VRBO or Booking.com link fills
// in the stay, and finds Airbnb stays for a trip's place, dates and filters (GET /v1/search?place=…). Optional: add a secret named FIRECRAWL_API_KEY to fall back to Firecrawl when a site blocks the lookup.
// Accounts: people sign in with a passkey (Face ID, Touch ID, Windows Hello, Android screen lock) or a backup code,
// and their account remembers which trips they belong to, so every device they sign in on shows the same trips.
// Group codes: a short code like K7QM-4XPA stands in for a trip's long private code when inviting people.

const ORIGINS = ['https://elijahsmith114.github.io', 'http://localhost:8766'];
const MAX = 5 * 1024 * 1024; // 5 MB per trip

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
/* Some sites answer with a "Redirecting to www.airbnb.co.uk" page (picked by where the request comes from)
   instead of the listing. Follow those, keeping cookies, until the real page arrives. */
const isRedirectPage = html => /<title>\s*Redirecting/i.test(html) || (html.length < 60000 && /http-equiv=["']?refresh/i.test(html)) || (html.length < 8000 && !/<meta[^>]+og:title|data-deferred-state|__NEXT_DATA__|ld\+json/i.test(html));
function redirectTarget(html, base) {
  const pick = [
    /http-equiv=["']?refresh["']?[^>]*content=["'][^"']*url=([^"'>\s]+)/i,
    /content=["'][^"']*url=([^"'>\s]+)["'][^>]*http-equiv=["']?refresh/i,
    /(?:window\.)?location(?:\.href)?\s*=\s*["']([^"']+)["']/i,
    /location\.replace\(\s*["']([^"']+)["']/i,
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i,
    /<a[^>]+href=["'](https?:\/\/[^"']+)["']/i,
  ];
  for (const re of pick) { const m = html.match(re); if (m) { try { return new URL(m[1].replace(/&amp;/g, '&'), base); } catch { } } }
  // only the site is named ("Redirecting to www.airbnb.co.uk"): same listing on that site
  const h = html.match(/Redirecting to\s+(?:https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})/i);
  if (h) { const u = new URL(base); u.hostname = h[1]; return u; }
  return null;
}
async function fetchListing(target) {
  let url = new URL(target), cookies = {}, status = 0;
  for (let hop = 0; hop < 5; hop++) {
    const headers = { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' };
    const ck = Object.entries(cookies).map(([k, v]) => k + '=' + v).join('; '); if (ck) headers.Cookie = ck;
    const r = await fetch(url.toString(), { headers, redirect: 'manual', cf: { cacheTtl: 600 } });
    status = r.status;
    const set = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : (r.headers.get('set-cookie') || '').split(/,(?=\s*[^;=\s]+=)/);
    set.forEach(c => { const m = String(c).match(/^\s*([^=;\s]+)=([^;]*)/); if (m) cookies[m[1]] = m[2]; });
    let next = null;
    if (status >= 300 && status < 400 && r.headers.get('location')) next = new URL(r.headers.get('location'), url);
    else if (r.ok) { const html = await r.text(); if (!isRedirectPage(html)) return { html, status, url }; next = redirectTarget(html, url); if (!next) return { html, status, url }; }
    else return { html: '', status, url };
    if (!/^https?:$/.test(next.protocol) || !LISTING_HOSTS.test(next.hostname)) return { html: '', status, url };
    url = next;
  }
  return { html: '', status, url };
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
    const got = await fetchListing(target);
    status = got.status;
    if (got.html && !isRedirectPage(got.html)) result = extract(got.html, got.url);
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


/* ---------- finding stays: Airbnb search results for the trip's place, dates and filters ---------- */
// Airbnb's own filter ids for the amenities StayRank offers; the rest are checked on the listing after it's added
const AIRBNB_AMENITY = { 'Wifi': 4, 'Kitchen': 8, 'Air conditioning': 5, 'Pool': 7, 'Hot tub': 25, 'Free parking': 9, 'Washer': 33, 'Dryer': 34, 'Fireplace': 27, 'BBQ': 99, 'Grill': 99, 'Gym': 15, 'EV charger': 97, 'Crib': 286, 'Self check-in': 51, 'Workspace': 47 };
const TYPE_WORDS = { house: /\b(home|house|townhouse|villa|cottage|bungalow|farm stay|chalet|lodge)\b/i, cabin: /\b(cabin|chalet|lodge|treehouse)\b/i, condo: /\b(condo|apartment|rental unit|loft|serviced apartment)\b/i, villa: /\b(villa|mansion)\b/i, cottage: /\b(cottage|bungalow|tiny home|guesthouse|guest suite)\b/i, unique: /\b(treehouse|dome|yurt|tent|barn|boat|castle|tiny home|camper|earth house|container|tower|windmill)\b/i };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
function airbnbSearchUrl(q) {
  const place = q.place.replace(/,\s*/g, '--').replace(/\s+/g, '-');
  const u = new URL(q.box ? 'https://www.airbnb.com/s/homes' : 'https://www.airbnb.com/s/' + encodeURIComponent(place).replace(/%2D/gi, '-') + '/homes');
  const p = u.searchParams;
  p.set('refinement_paths[]', '/homes');
  if (q.box) {
    // a map area: everywhere within reach of the group, not one town
    const [n, e, so, w] = q.box;
    p.set('ne_lat', n.toFixed(4)); p.set('ne_lng', e.toFixed(4)); p.set('sw_lat', so.toFixed(4)); p.set('sw_lng', w.toFixed(4));
    p.set('search_by_map', 'true'); p.set('search_type', 'user_map_move');
    p.set('zoom_level', String(Math.max(5, Math.min(12, Math.round(Math.log2(360 / Math.max(.05, e - w)) + 1)))));
  }
  if (q.checkIn && q.checkOut) { p.set('checkin', q.checkIn); p.set('checkout', q.checkOut); }
  if (q.adults) p.set('adults', String(q.adults));
  if (q.minBedrooms) p.set('min_bedrooms', String(q.minBedrooms));
  if (q.minBeds) p.set('min_beds', String(q.minBeds));
  if (q.minBaths) p.set('min_bathrooms', String(q.minBaths));
  if (q.priceMax) { p.set('price_max', String(q.priceMax)); p.set('price_filter_input_type', '2'); p.set('price_filter_num_nights', String(q.nights || 1)); }
  if (q.entire) p.append('room_types[]', 'Entire home/apt');
  if (q.pets) p.set('pets', '1');
  [...new Set(q.amenities.map(a => AIRBNB_AMENITY[a]).filter(Boolean))].forEach(id => p.append('amenities[]', String(id)));
  if (q.cursor) { p.set('cursor', q.cursor); p.set('pagination_search', 'true'); }
  return u;
}
const toNum = s => { const m = String(s || '').replace(/,/g, '').match(/\d+(?:\.\d+)?/); return m ? +m[0] : null; };
function searchResults(html) {
  const found = [];
  const walk = o => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (o.__typename === 'StaySearchResult') { found.push(o); return; }
    for (const k in o) walk(o[k]);
  };
  for (const m of html.matchAll(/<script[^>]*data-deferred-state[^>]*>([\s\S]*?)<\/script>/g)) { try { walk(JSON.parse(m[1])); } catch { } }
  const out = [], seen = new Set();
  for (const r of found) {
    const d = r.demandStayListing || {};
    let id = '';
    try { id = (atob(d.id || '').match(/:(\d+)$/) || [])[1] || ''; } catch { }
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const lines = [].concat((r.structuredContent || {}).primaryLine || [], (r.structuredContent || {}).mapPrimaryLine || []).map(x => String(x && x.body || ''));
    const pick = re => { const l = lines.find(x => re.test(x)); return l ? toNum(l) : null; };
    const pl = (r.structuredDisplayPrice || {}).primaryLine || {};
    const priceText = pl.price || pl.discountedPrice || '';
    const nightsM = String(pl.qualifier || pl.accessibilityLabel || '').match(/(\d+)\s*nights?/i);
    const rat = String(r.avgRatingLocalized || '').match(/^\s*([\d.]+)\s*(?:\(([\d,]+)\))?/) || String(r.avgRatingA11yLabel || '').match(/([\d.]+) out of 5()/);
    const kind = String(r.title || '');
    const loc = d.location && d.location.coordinate;
    const msgs = (r.paymentMessages || []).map(x => x && x.text).filter(Boolean);
    out.push({
      id, url: 'https://www.airbnb.com/rooms/' + id,
      name: (d.description && d.description.name && d.description.name.localizedStringWithTranslationPreference) || (typeof r.nameLocalized === 'string' ? r.nameLocalized : (r.nameLocalized && r.nameLocalized.localizedStringWithTranslationPreference)) || kind,
      kind: (kind.match(/^(.+?)\s+in\s+/i) || [, ''])[1], place: (kind.match(/\s+in\s+(.+)$/i) || [, ''])[1], about: String(r.subtitle || ''),
      photo: ((r.contextualPictures || [])[0] || {}).picture || '',
      total: toNum(priceText), priceText, was: pl.originalPrice ? toNum(pl.originalPrice) : null, nights: nightsM ? +nightsM[1] : null,
      rating: rat ? +rat[1] : null, reviews: rat && rat[2] ? +rat[2].replace(/,/g, '') : 0, isNew: /^new$/i.test(String(r.avgRatingLocalized || '')),
      bedrooms: pick(/bedroom/i) ?? (lines.some(x => /studio/i.test(x)) ? 0 : null), beds: pick(/\bbeds?\b/i), baths: pick(/bath/i),
      freeCancel: msgs.some(x => /free cancellation/i.test(x)), superhost: (r.badges || []).some(b => /superhost/i.test(JSON.stringify(b))), guestFavorite: (r.badges || []).some(b => /guest favou?rite/i.test(JSON.stringify(b))),
      lat: loc ? loc.latitude : null, lng: loc ? loc.longitude : null,
    });
  }
  let cursors = [];
  const cm = html.match(/"pageCursors":\[([^\]]*)\]/);
  if (cm) { try { cursors = JSON.parse('[' + cm[1] + ']').filter(x => typeof x === 'string'); } catch { } }
  return { items: out, cursors };
}
async function handleSearch(req, env, url) {
  const sp = url.searchParams, int = (k, max) => { const v = Math.floor(+sp.get(k) || 0); return v > 0 ? Math.min(v, max) : 0; };
  const q = {
    place: String(sp.get('place') || '').replace(/[^\p{L}\p{N} ,.'-]/gu, '').trim().slice(0, 80),
    checkIn: ISO.test(sp.get('check_in') || '') ? sp.get('check_in') : '', checkOut: ISO.test(sp.get('check_out') || '') ? sp.get('check_out') : '',
    adults: int('adults', 16), minBedrooms: int('min_bedrooms', 50), minBeds: int('min_beds', 50), minBaths: int('min_baths', 50),
    priceMax: int('price_max', 1000000), type: String(sp.get('type') || ''), entire: sp.get('entire') !== '0', pets: sp.get('pets') === '1',
    amenities: String(sp.get('amenities') || '').split(',').map(x => x.trim()).filter(Boolean).slice(0, 20),
    cursor: /^[A-Za-z0-9+/=]{8,400}$/.test(sp.get('cursor') || '') ? sp.get('cursor') : '',
  };
  const box = ['ne_lat', 'ne_lng', 'sw_lat', 'sw_lng'].map(k => +sp.get(k));
  if (box.every(isFinite) && sp.get('ne_lat') && box[0] > box[2] && box[1] > box[3] && Math.abs(box[0]) <= 85 && Math.abs(box[2]) <= 85 && box[0] - box[2] <= 30 && box[1] - box[3] <= 60) q.box = box;
  if (!q.box && q.place.length < 2) return json(req, { error: 'no_place' }, 400);
  const nights = q.checkIn && q.checkOut ? Math.round((Date.parse(q.checkOut) - Date.parse(q.checkIn)) / 864e5) : 0;
  if (nights < 0 || nights > 60) return json(req, { error: 'bad_dates' }, 400);
  q.nights = nights || 1;
  // Airbnb's price filter is per night; the app sends the most the whole stay may cost
  const totalMax = q.priceMax; if (q.priceMax) q.priceMax = Math.ceil(q.priceMax / q.nights);
  const target = airbnbSearchUrl(q);
  let got;
  try { got = await fetchListing(target); } catch { got = { html: '', status: 0 }; }
  if (!got.html) return json(req, { error: 'blocked', status: got.status, url: target.toString() }, 502);
  const { items, cursors } = searchResults(got.html);
  const typeRe = TYPE_WORDS[q.type];
  // Airbnb mixes in suggestions for other dates; keep only prices for the trip's own nights
  const shown = items.filter(x => (!nights || !x.nights || x.nights === nights)
    && (!typeRe || typeRe.test(x.kind))
    && (!totalMax || x.total == null || x.total <= totalMax * 1.15)
    && (!q.minBedrooms || x.bedrooms == null || x.bedrooms >= q.minBedrooms)
    && (!q.minBeds || x.beds == null || x.beds >= q.minBeds));
  // the next page is the cursor after the one used for this page
  const at = q.cursor ? cursors.indexOf(q.cursor) : 0;
  const next = cursors.length && at >= 0 && at + 1 < cursors.length ? cursors[at + 1] : '';
  return json(req, { ok: true, url: target.toString(), nights, items: shown, total: items.length, next });
}


/* ---------- travel: where a place is, and how long the drive takes ---------- */
// OpenStreetMap's Nominatim finds a town or address; the OSRM route server gives driving miles and times.
// Both are free public services, so answers are cached and requests kept small.
const GEO_UA = 'StayRank/1.0 (+https://elijahsmith114.github.io/stayrank/)';
async function cachedJson(url, ttl) {
  const r = await fetch(url, { headers: { 'User-Agent': GEO_UA, Accept: 'application/json', 'Accept-Language': 'en' }, cf: { cacheTtl: ttl, cacheEverything: true } });
  if (!r.ok) throw new Error('upstream ' + r.status);
  return r.json();
}
async function handleGeo(req, url) {
  const q = String(url.searchParams.get('q') || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 160);
  if (q.length < 2) return json(req, { error: 'no_place' }, 400);
  try {
    const j = await cachedJson('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q, format: 'jsonv2', limit: '1', addressdetails: '1' }), 30 * 86400);
    const h = Array.isArray(j) && j[0];
    if (!h) return json(req, { error: 'not_found' }, 404);
    const a = h.address || {};
    const town = a.city || a.town || a.village || a.hamlet || a.municipality || a.county || '';
    const region = a.state || a.region || a.province || '';
    const label = [town, region && region !== town ? (a['ISO3166-2-lvl4'] && a.country_code === 'us' ? a['ISO3166-2-lvl4'].split('-')[1] : region) : '', a.country_code && a.country_code !== 'us' ? a.country : ''].filter(Boolean).join(', ') || h.display_name;
    return json(req, { ok: true, lat: +(+h.lat).toFixed(5), lng: +(+h.lon).toFixed(5), label, country: a.country_code || '' });
  } catch { return json(req, { error: 'unavailable' }, 502); }
}
const isPt = p => Array.isArray(p) && p.length === 2 && p.every(x => typeof x === 'number' && isFinite(x)) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
async function handleRoute(req) {
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);
  const b = await bodyOf(req);
  const from = b && Array.isArray(b.from) ? b.from.filter(isPt).slice(0, 25) : [];
  const to = b && Array.isArray(b.to) ? b.to.filter(isPt).slice(0, 60) : [];
  if (!from.length || !to.length) return json(req, { error: 'bad_points' }, 400);
  const pts = from.concat(to).map(([la, ln]) => ln.toFixed(5) + ',' + la.toFixed(5)).join(';');
  const src = from.map((_, i) => i).join(';'), dst = to.map((_, i) => i + from.length).join(';');
  try {
    const j = await cachedJson(`https://router.project-osrm.org/table/v1/driving/${pts}?sources=${src}&destinations=${dst}&annotations=duration,distance`, 7 * 86400);
    if (j.code !== 'Ok') throw new Error(j.code);
    const miles = j.distances.map(r => r.map(m => m == null ? null : Math.round(m / 160.934) / 10));
    // the public server's long-distance times run slow (about 48 mph across interstates), so cap them at typical highway pace
    const minutes = j.durations.map((r, a) => r.map((sec, b) => sec == null ? null : Math.round(Math.min(sec / 60, miles[a][b] / 62 * 60 + 25))));
    return json(req, { ok: true, miles, minutes });
  } catch { return json(req, { error: 'unavailable' }, 502); }
}


/* ---------- helpers for accounts and group codes ---------- */
const b64u = buf => { let s = ''; new Uint8Array(buf).forEach(c => s += String.fromCharCode(c)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), c => c.charCodeAt(0));
const rand = n => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof s === 'string' ? enc.encode(s) : s));
const shaHex = async s => hex(await sha(s));
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
const readable = n => { const b = crypto.getRandomValues(new Uint8Array(n)); let o = ''; for (const x of b) o += ALPHA[x % 31]; return o; };
const bodyOf = async req => { try { return await req.json(); } catch { return null; } };
const isB64u = (s, min = 16, max = 1400) => typeof s === 'string' && s.length >= min && s.length <= max && /^[A-Za-z0-9_-]+$/.test(s);
const YEAR = 365 * 24 * 3600, SESSION = 180 * 24 * 3600;

/* passkeys are tied to the site that asked for them */
function rpFor(req) {
  const origin = req.headers.get('Origin') || '';
  if (!ORIGINS.includes(origin)) return null;
  return { origin, id: new URL(origin).hostname };
}
async function takeChallenge(env, ch, type, rp) {
  if (!isB64u(ch, 20, 100)) return null;
  const k = 'chal:' + ch, c = await env.STAYRANK.get(k, 'json');
  if (!c) return null;
  await env.STAYRANK.delete(k); // each challenge works once
  return c.type === type && c.origin === rp.origin && c.exp > Date.now() ? c : null;
}
function checkClient(cdBytes, type, ch, rp) {
  let cd; try { cd = JSON.parse(new TextDecoder().decode(cdBytes)); } catch { return false; }
  return cd.type === type && cd.challenge === ch && cd.origin === rp.origin;
}
async function importKey(spki, alg) {
  if (alg === -7) return crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  if (alg === -257) return crypto.subtle.importKey('spki', spki, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  throw new Error('alg');
}
// ECDSA signatures arrive DER-encoded; WebCrypto wants the raw 64-byte form
function derToRaw(der) {
  let i = 2; if (der[1] & 0x80) i = 2 + (der[1] & 0x7f);
  const part = () => { if (der[i++] !== 2) throw new Error('der'); const len = der[i++]; let v = der.slice(i, i + len); i += len; while (v.length > 32 && v[0] === 0) v = v.slice(1); const o = new Uint8Array(32); o.set(v, 32 - v.length); return o; };
  const out = new Uint8Array(64); out.set(part(), 0); out.set(part(), 32); return out;
}
const pub = u => ({ name: u.name, created: u.created, passkeys: u.creds.length, trips: u.trips || {} });
async function newSession(env, uid) {
  const token = rand(32);
  await env.STAYRANK.put('sess:' + await shaHex(token), JSON.stringify({ uid, at: Date.now() }), { expirationTtl: SESSION });
  return token;
}
async function newRecovery(env, user) {
  if (user.rec) await env.STAYRANK.delete('rec:' + user.rec);
  const code = readable(16).match(/.{4}/g).join('-');
  user.rec = await shaHex('stayrank-rec:' + code.replace(/-/g, ''));
  await env.STAYRANK.put('rec:' + user.rec, user.uid);
  return code;
}
async function sessionUser(req, env) {
  const tok = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!isB64u(tok, 40, 60)) return null;
  const s = await env.STAYRANK.get('sess:' + await shaHex(tok), 'json');
  if (!s) return null;
  const user = await env.STAYRANK.get('user:' + s.uid, 'json');
  return user ? { user, tok } : null;
}
const saveUser = (env, u) => env.STAYRANK.put('user:' + u.uid, JSON.stringify(u));
const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 60);
const TRIP_CODE = /^[A-Za-z0-9-]{24,128}$/;

async function handleAuth(req, env, path) {
  const rp = rpFor(req);
  if (!rp) return json(req, { error: 'origin' }, 403);
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);
  const b = (await bodyOf(req)) || {};

  // a new passkey: a new account, or another device for a signed-in account
  if (path === '/v1/auth/register/options') {
    const me = await sessionUser(req, env);
    const ch = rand(32), uid = me ? me.user.uid : rand(16);
    await env.STAYRANK.put('chal:' + ch, JSON.stringify({ type: 'reg', uid, existing: !!me, origin: rp.origin, exp: Date.now() + 300000 }), { expirationTtl: 300 });
    return json(req, { challenge: ch, rp: { id: rp.id, name: 'StayRank' }, user: { id: uid }, exclude: me ? me.user.creds.map(c => c.id) : [] });
  }
  if (path === '/v1/auth/register/verify') {
    const c = await takeChallenge(env, b.challenge, 'reg', rp);
    if (!c) return json(req, { error: 'challenge' }, 400);
    if (!isB64u(b.id, 16, 1400) || !isB64u(b.clientDataJSON, 20, 4000) || !isB64u(b.publicKey, 40, 1400) || ![-7, -257].includes(b.alg)) return json(req, { error: 'bad_body' }, 400);
    if (!checkClient(unb64u(b.clientDataJSON), 'webauthn.create', b.challenge, rp)) return json(req, { error: 'client_data' }, 400);
    try { await importKey(unb64u(b.publicKey), b.alg); } catch { return json(req, { error: 'bad_key' }, 400); }
    if (await env.STAYRANK.get('cred:' + b.id)) return json(req, { error: 'exists' }, 409);
    let user = c.existing ? await env.STAYRANK.get('user:' + c.uid, 'json') : null;
    if (c.existing && !user) return json(req, { error: 'no_account' }, 400);
    let recovery = null;
    if (!user) {
      const name = cleanName(b.name);
      if (!name) return json(req, { error: 'name' }, 400);
      user = { uid: c.uid, name, created: Date.now(), creds: [], trips: {} };
      recovery = await newRecovery(env, user);
    }
    user.creds.push({ id: b.id, pk: b.publicKey, alg: b.alg, at: Date.now(), label: cleanName(b.label).slice(0, 40) });
    await env.STAYRANK.put('cred:' + b.id, user.uid);
    await saveUser(env, user);
    const token = c.existing ? null : await newSession(env, user.uid);
    return json(req, { token, recovery, user: pub(user) });
  }
  if (path === '/v1/auth/login/options') {
    const ch = rand(32);
    await env.STAYRANK.put('chal:' + ch, JSON.stringify({ type: 'login', origin: rp.origin, exp: Date.now() + 300000 }), { expirationTtl: 300 });
    return json(req, { challenge: ch, rpId: rp.id });
  }
  if (path === '/v1/auth/login/verify') {
    const c = await takeChallenge(env, b.challenge, 'login', rp);
    if (!c) return json(req, { error: 'challenge' }, 400);
    if (!isB64u(b.id, 16, 1400) || !isB64u(b.clientDataJSON, 20, 4000) || !isB64u(b.authenticatorData, 40, 4000) || !isB64u(b.signature, 40, 1400)) return json(req, { error: 'bad_body' }, 400);
    const uid = await env.STAYRANK.get('cred:' + b.id);
    const user = uid && await env.STAYRANK.get('user:' + uid, 'json');
    const cred = user && user.creds.find(x => x.id === b.id);
    if (!cred) return json(req, { error: 'unknown_passkey' }, 404);
    const cd = unb64u(b.clientDataJSON), ad = unb64u(b.authenticatorData);
    if (!checkClient(cd, 'webauthn.get', b.challenge, rp)) return json(req, { error: 'client_data' }, 400);
    const rpHash = await sha(rp.id);
    if (ad.length < 37 || rpHash.some((x, i) => ad[i] !== x) || !(ad[32] & 1)) return json(req, { error: 'auth_data' }, 400);
    const signed = new Uint8Array(ad.length + 32); signed.set(ad); signed.set(await sha(cd), ad.length);
    let ok = false;
    try {
      const key = await importKey(unb64u(cred.pk), cred.alg), sig = unb64u(b.signature);
      ok = cred.alg === -7
        ? await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(sig), signed)
        : await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, signed);
    } catch { ok = false; }
    if (!ok) return json(req, { error: 'signature' }, 401);
    return json(req, { token: await newSession(env, user.uid), user: pub(user) });
  }
  if (path === '/v1/auth/recover') {
    const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 16) return json(req, { error: 'bad_code' }, 400);
    const uid = await env.STAYRANK.get('rec:' + await shaHex('stayrank-rec:' + code));
    const user = uid && await env.STAYRANK.get('user:' + uid, 'json');
    if (!user) return json(req, { error: 'unknown_code' }, 404);
    return json(req, { token: await newSession(env, user.uid), user: pub(user) });
  }
  if (path === '/v1/auth/logout') {
    const tok = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (isB64u(tok, 40, 60)) await env.STAYRANK.delete('sess:' + await shaHex(tok));
    return json(req, { ok: true });
  }
  return json(req, { error: 'not_found' }, 404);
}

/* the signed-in person's account: name and the trips they belong to */
async function handleMe(req, env, path) {
  const me = await sessionUser(req, env);
  if (!me) return json(req, { error: 'signed_out' }, 401);
  const u = me.user;
  if (path === '/v1/me' && req.method === 'GET') return json(req, { user: pub(u) });
  if (path === '/v1/me' && req.method === 'PUT') {
    const b = (await bodyOf(req)) || {};
    if (b.name !== undefined) { const n = cleanName(b.name); if (n) u.name = n; }
    // trips merge one by one, newest change wins, so two devices can update at once
    const incoming = b.trips && typeof b.trips === 'object' ? b.trips : {};
    u.trips = u.trips || {};
    for (const [code, e] of Object.entries(incoming).slice(0, 500)) {
      if (!TRIP_CODE.test(code) || !e || typeof e.u !== 'number') continue;
      const cur = u.trips[code];
      if (cur && cur.u >= e.u) continue;
      u.trips[code] = e.del ? { del: 1, u: e.u } : { name: cleanName(e.name), me: typeof e.me === 'string' ? e.me.slice(0, 40) : '', u: e.u };
    }
    if (Object.keys(u.trips).length > 1000) return json(req, { error: 'too_many' }, 413);
    await saveUser(env, u);
    return json(req, { user: pub(u) });
  }
  if (path === '/v1/me/recovery' && req.method === 'POST') {
    const code = await newRecovery(env, u); await saveUser(env, u);
    return json(req, { recovery: code });
  }
  return json(req, { error: 'not_found' }, 404);
}

/* short group codes: the trip's long code is stored encrypted with a key made from the short code */
async function inviteKey(short) {
  const raw = await sha('stayrank-invite-key:' + short);
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const inviteSlot = async short => 'inv:' + await shaHex('stayrank-invite:' + short);
const cleanShort = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
async function handleInvite(req, env, url) {
  if (req.method === 'GET') {
    const short = cleanShort(url.searchParams.get('c'));
    if (short.length !== 8 || [...short].some(ch => !ALPHA.includes(ch))) return json(req, { error: 'bad_code' }, 400);
    const rec = await env.STAYRANK.get(await inviteSlot(short), 'json');
    if (!rec) return json(req, { error: 'unknown_code' }, 404);
    try {
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(rec.iv) }, await inviteKey(short), unb64u(rec.ct));
      return json(req, { code: new TextDecoder().decode(pt) });
    } catch { return json(req, { error: 'unknown_code' }, 404); }
  }
  if (req.method === 'POST') {
    // only someone who already has the trip's long code can make a group code for it
    const code = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!TRIP_CODE.test(code)) return json(req, { error: 'bad_code' }, 401);
    const b = (await bodyOf(req)) || {}, tripHash = await keyFor(code);
    const store = async short => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await inviteKey(short), enc.encode(code));
      await env.STAYRANK.put(await inviteSlot(short), JSON.stringify({ trip: tripHash, iv: b64u(iv), ct: b64u(ct) }), { expirationTtl: YEAR });
    };
    const want = cleanShort(b.short);
    if (want.length === 8) {
      const cur = await env.STAYRANK.get(await inviteSlot(want), 'json');
      if (cur && cur.trip === tripHash) { await store(want); return json(req, { short: want }); }
      if (!cur && [...want].every(ch => ALPHA.includes(ch))) { await store(want); return json(req, { short: want }); }
    }
    for (let i = 0; i < 5; i++) {
      const short = readable(8);
      if (await env.STAYRANK.get(await inviteSlot(short))) continue;
      await store(short);
      return json(req, { short });
    }
    return json(req, { error: 'busy' }, 503);
  }
  return json(req, { error: 'method' }, 405);
}

/* date polls: a link for group chats (GroupMe, WhatsApp, texts) that shows only the date options and lets
   each person answer for themselves, without the trip's private code. The poll id unlocks the code here. */
async function pollKey(id) { return crypto.subtle.importKey('raw', await sha('stayrank-poll-key:' + id), 'AES-GCM', false, ['encrypt', 'decrypt']); }
const pollSlot = async id => 'poll:' + await shaHex('stayrank-poll:' + id);
const ANSWERS = ['yes', 'maybe', 'no', ''];
// a suggested stay: real dates, check-out after check-in, 1 to 30 nights, from today up to 3 years out
const ISO_DAY = /^\d{4}-\d\d-\d\d$/;
function checkStay(a, b) {
  const day = s => { if (!ISO_DAY.test(s || '')) return null; const d = new Date(s + 'T00:00:00Z'); return isNaN(d) || d.toISOString().slice(0, 10) !== s ? null : d; };
  const A = day(a), B = day(b);
  if (!A || !B) return 'bad_dates';
  const n = Math.round((B - A) / 864e5), today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z') - 864e5;
  if (n < 1) return 'end_before_start';
  if (n > 30) return 'too_long';
  if (A < today) return 'past';
  if (A - today > 3 * 366 * 864e5) return 'too_far';
  return '';
}
const pollName = s => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
function pollView(d, rev) {
  const live = o => Object.values(o || {}).filter(x => x && !x.del);
  const meta = d.meta || {}, opts = live(d.dateopts).filter(o => /^\d{4}-\d\d-\d\d$/.test(o.checkIn) && /^\d{4}-\d\d-\d\d$/.test(o.checkOut)).sort((a, b) => a.checkIn.localeCompare(b.checkIn));
  const people = live(d.people).sort((a, b) => (a.role === 'organizer' ? -1 : 0) - (b.role === 'organizer' ? -1 : 0) || (a.order || 0) - (b.order || 0) || String(a.name).localeCompare(String(b.name)));
  const ids = new Set(people.map(p => p.id)), answers = {};
  live(d.votes).forEach(v => { if (!ids.has(v.id) || !v.dates) return; const a = {}; opts.forEach(o => { if (['yes', 'maybe', 'no'].includes(v.dates[o.id])) a[o.id] = v.dates[o.id]; }); if (Object.keys(a).length) answers[v.id] = a; });
  return { ok: true, rev, trip: String(meta.name || 'Our trip').slice(0, 80), dest: String(meta.dest || '').slice(0, 80), chosen: meta.checkIn ? { checkIn: meta.checkIn, checkOut: meta.checkOut } : null,
    dates: opts.map(o => ({ id: o.id, checkIn: o.checkIn, checkOut: o.checkOut, sug: !!o.sug, picked: !!o.picked, by: ids.has(o.by) ? o.by : '' })), people: people.map(p => ({ id: p.id, name: String(p.name || '').slice(0, 40), org: p.role === 'organizer' })), answers };
}
async function handlePoll(req, env, url) {
  if (req.method === 'POST' && !url.searchParams.get('p')) {
    // only someone with the trip's private code can make its poll link
    const code = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!TRIP_CODE.test(code)) return json(req, { error: 'bad_code' }, 401);
    const b = (await bodyOf(req)) || {}, tripHash = await keyFor(code);
    const store = async id => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await pollKey(id), enc.encode(code));
      await env.STAYRANK.put(await pollSlot(id), JSON.stringify({ trip: tripHash, iv: b64u(iv), ct: b64u(ct) }), { expirationTtl: YEAR });
    };
    const want = String(b.poll || '').replace(/[^A-Za-z0-9]/g, '');
    if (want.length === 12 && !b.renew) {
      const cur = await env.STAYRANK.get(await pollSlot(want), 'json');
      if (cur && cur.trip === tripHash) { await store(want); return json(req, { poll: want }); }
    }
    if (b.renew && want.length === 12) { const cur = await env.STAYRANK.get(await pollSlot(want), 'json'); if (cur && cur.trip === tripHash) await env.STAYRANK.delete(await pollSlot(want)); }
    const id = readable(12);
    await store(id);
    return json(req, { poll: id });
  }
  const id = String(url.searchParams.get('p') || '').replace(/[^A-Za-z0-9]/g, '');
  if (id.length !== 12) return json(req, { error: 'bad_poll' }, 400);
  const rec = await env.STAYRANK.get(await pollSlot(id), 'json');
  if (!rec) return json(req, { error: 'unknown_poll' }, 404);
  let code;
  try { code = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(rec.iv) }, await pollKey(id), unb64u(rec.ct))); } catch { return json(req, { error: 'unknown_poll' }, 404); }
  const key = await keyFor(code);
  if (req.method === 'GET') {
    const cur = await env.STAYRANK.get(key, 'json');
    if (!cur || !cur.data) return json(req, { error: 'no_trip' }, 404);
    return json(req, pollView(cur.data, cur.rev));
  }
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405);
  const b = (await bodyOf(req)) || {};
  const name = pollName(b.name), ans = b.answers && typeof b.answers === 'object' ? b.answers : {};
  if (!b.person && name.length < 1) return json(req, { error: 'no_name' }, 400);
  const sg = b.suggest && typeof b.suggest === 'object' ? { checkIn: String(b.suggest.checkIn || ''), checkOut: String(b.suggest.checkOut || '') } : null;
  if (sg) { const bad = checkStay(sg.checkIn, sg.checkOut); if (bad) return json(req, { error: bad }, 400); }
  {
    // the app merges by each record's time, so a save it makes at the same moment is merged, not lost
    const cur = await env.STAYRANK.get(key, 'json');
    if (!cur || !cur.data) return json(req, { error: 'no_trip' }, 404);
    const d = cur.data, t = Date.now();
    d.people = d.people || {}; d.votes = d.votes || {}; d.dateopts = d.dateopts || {};
    let pid = typeof b.person === 'string' && d.people[b.person] && !d.people[b.person].del ? b.person : '';
    if (!pid) {
      const same = Object.values(d.people).find(p => p && !p.del && String(p.name || '').trim().toLowerCase() === name.toLowerCase());
      if (same) pid = same.id;
      else {
        if (Object.values(d.people).filter(p => p && !p.del).length >= 60) return json(req, { error: 'too_many_people' }, 400);
        pid = 'pl' + readable(9).toLowerCase();
        const order = Math.max(0, ...Object.values(d.people).map(p => (p && p.order) || 0)) + 1;
        d.people[pid] = { id: pid, name, role: 'member', order, via: 'poll', u: t };
      }
    }
    const v = d.votes[pid] && !d.votes[pid].del ? d.votes[pid] : { id: pid, stars: {}, deal: {}, rank: [] };
    const dates = Object.assign({}, v.dates);
    let changed = 0, note = '';
    const live = Object.values(d.dateopts).filter(o => o && !o.del), org = d.people[pid] && d.people[pid].role === 'organizer';
    const mineSug = live.filter(o => (o.sug || o.picked) && o.by === pid);
    const isChosen = o => d.meta && d.meta.checkIn === o.checkIn && d.meta.checkOut === o.checkOut;
    if (sg) {
      const same = live.find(o => o.checkIn === sg.checkIn && o.checkOut === sg.checkOut);
      if (same) { dates[same.id] = 'yes'; changed++; note = 'dup'; } // already in the poll: count it as a yes instead
      else {
        if (live.length >= 40) return json(req, { error: 'too_many_dates' }, 400);
        // everyone but the organizer gets one suggestion; a new one replaces the old (unless it was already picked)
        if (!org) for (const o of mineSug) { if (isChosen(o)) return json(req, { error: 'picked' }, 400); d.dateopts[o.id] = { id: o.id, del: 1, u: t }; delete dates[o.id]; }
        const oid = 'dp' + readable(9).toLowerCase();
        d.dateopts[oid] = { id: oid, checkIn: sg.checkIn, checkOut: sg.checkOut, by: pid, created: t, sug: !org, via: 'poll', u: t };
        dates[oid] = 'yes'; changed++; note = 'added';
      }
    }
    if (b.unsuggest && !org) for (const o of mineSug) { if (isChosen(o)) return json(req, { error: 'picked' }, 400); d.dateopts[o.id] = { id: o.id, del: 1, u: t }; delete dates[o.id]; changed++; note = 'removed'; }
    for (const [oid, a] of Object.entries(ans)) {
      if (!d.dateopts[oid] || d.dateopts[oid].del || !ANSWERS.includes(a)) continue;
      if ((dates[oid] || '') !== a) { dates[oid] = a; changed++; }
    }
    d.votes[pid] = Object.assign({}, v, { id: pid, dates, u: t });
    const next = { rev: cur.rev + 1, at: t, data: d };
    await env.STAYRANK.put(key, JSON.stringify(next), { expirationTtl: YEAR });
    return json(req, Object.assign(pollView(d, next.rev), { me: pid, changed, note }));
  }
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    const url = new URL(req.url);
    if (url.pathname === '/') return json(req, { ok: true, app: 'stayrank-sync', import: true, search: true, travel: true, accounts: true, invites: true, polls: true, firecrawl: !!env.FIRECRAWL_API_KEY });
    if (url.pathname === '/v1/import' && req.method === 'GET') return handleImport(req, env, url);
    if (url.pathname === '/v1/search' && req.method === 'GET') return handleSearch(req, env, url);
    if (url.pathname === '/v1/geo' && req.method === 'GET') return handleGeo(req, url);
    if (url.pathname === '/v1/route') return handleRoute(req);
    if (!env.STAYRANK) return json(req, { error: 'kv_not_bound' }, 500);
    if (url.pathname.startsWith('/v1/auth/')) return handleAuth(req, env, url.pathname);
    if (url.pathname === '/v1/me' || url.pathname.startsWith('/v1/me/')) return handleMe(req, env, url.pathname);
    if (url.pathname === '/v1/invite') return handleInvite(req, env, url);
    if (url.pathname === '/v1/poll') return handlePoll(req, env, url);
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
