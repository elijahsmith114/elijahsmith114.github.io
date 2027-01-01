// Sawhorse core: every calculation, no page access, so it can be tested with node.
// Plan coordinates are in feet: x runs left to right with 0 in the middle, y runs from the rear (0) to the front.
(function (root, make) { const m = make(typeof module === 'object' ? require('./catalog.js') : root.Catalog); if (typeof module === 'object') module.exports = m; else root.Core = m; })(this, function (Cat) {
'use strict';
const { PRICES, PRO, OBJECTS } = Cat;
const KINDS = { tri: 'Triangular pavilion', rect: 'Rectangular pavilion', patio: 'Patio', deck: 'Deck', kitchen: 'Kitchen', bath: 'Bathroom' };
const TRADES = { site: 'Site prep and grading', frame: 'Frame and roof', deckt: 'Deck', patio: 'Patio', drain: 'Roof water', elec: 'Electrical', room: 'Room remodel', furnish: 'Furniture and fixtures', permit: 'Permits' };
const isRoom = o => o.kind === 'kitchen' || o.kind === 'bath', isPav = o => o.kind === 'tri' || o.kind === 'rect';
const clone = x => JSON.parse(JSON.stringify(x)), sum = (a, f = x => x) => a.reduce((s, x) => s + f(x), 0), r1 = x => Math.round(x * 10) / 10, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const uid = () => { const a = 'abcdefghijkmnpqrstuvwxyz23456789'; let s = ''; for (const b of globalThis.crypto.getRandomValues(new Uint8Array(8))) s += a[b % 32]; return s; };
const ftin = v => { const s = v < 0 ? '-' : ''; let i = Math.round(Math.abs(v) * 12); const f = Math.floor(i / 12); i -= f * 12; return s + f + "'" + (i ? '-' + i + '"' : ''); };
// Reads 14, 14.5, 14'6", 14' 6, 14-6 or 6".
const feet = s => { s = String(s).trim().replace(/[’′]/g, "'").replace(/[”″]|''/g, '"'); let m; if ((m = /^(-?)(\d+(?:\.\d+)?)\s*(?:'|ft|-|\s)\s*-?\s*(\d+(?:\.\d+)?)\s*(?:"|in)?$/.exec(s))) return (m[1] ? -1 : 1) * (+m[2] + m[3] / 12); if ((m = /^(-?\d+(?:\.\d+)?)\s*(?:"|in)$/.exec(s))) return m[1] / 12; if ((m = /^(-?\d*\.?\d+)\s*(?:'|ft)?$/.exec(s))) return +m[1]; return NaN; };
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m - 1, d + n)); };
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00Z') - Date.parse(a + 'T00:00Z')) / 864e5);

/* ---------- Projects and options ---------- */
const obj = (t, x, y, rot = 0, more = {}) => ({ id: uid(), t, x, y, rot, ...more });
const DEF = {
  tri: { W: 14, D: 12.5, skew: 0, Hr: 11.5, Hf: 8, oh: 1.5, so: 0.75, oc: 2, roof: 'metal', gutter: true, patio: true, margin: 2.5, bulge: 4, mix: { step: 40, flag: 35, brick: 25 }, strings: 2 },
  rect: { W: 14, D: 12, Hr: 11, Hf: 8, oh: 1.5, so: 0.75, oc: 2, roof: 'metal', gutter: true, patio: true, margin: 2, bulge: 0, mix: { step: 100, flag: 0, brick: 0 }, strings: 2 },
  patio: { W: 16, D: 14, patio: true, margin: 0, bulge: 2, mix: { step: 60, flag: 40, brick: 0 }, strings: 0 },
  deck: { W: 16, D: 12, H: 2, strings: 0 }, kitchen: { W: 12, D: 12.5, Hr: 8 }, bath: { W: 8, D: 7.5, Hr: 8 }
};
const newOption = (kind, name) => {
  const o = { id: uid(), name: name || KINDS[kind], kind, ...clone(DEF[kind]), objects: [] }, W = o.W / 2, D = o.D;
  if (kind === 'kitchen') o.objects = [obj('fridge', -W + 1.5, 1.3), obj('base30', -W + 4.3, 1), obj('sink36', -W + 7.05, 1), obj('dish', -W + 9.55, 1), obj('range', W - 1.1, 4.5, 90), obj('base36', W - 1, 7.3, 90), obj('wall30', -W + 4.3, 0.5), obj('island', -0.6, 6.5), obj('window', -W + 7.05, 0), obj('door', -W, 10, 90)];
  if (kind === 'bath') o.objects = [obj('tub', -W + 1.25, 2.5, 90), obj('toilet', -0.25, 1.2), obj('vanity', W - 1.5, 0.9), obj('door', 1.5, D), obj('window', -W, 2.5, 90)];
  return o;
};
const newProject = (kind, name) => ({
  id: uid(), name: name || KINDS[kind], kind, place: 'Atlanta, GA', notes: '', start: iso(new Date()), hours: 12, tax: 8.9, cont: 15, permitDays: 30, budget: null,
  site: { zl: 0, zr: 0, zf: 0, measured: false, fall: 2, dir: 'auto', house: 'none', bank: false, raise: 0, run: 75, runMeasured: false, rain: 7.76 },
  prices: {}, done: {}, hire: { elec: 'pro' }, photos: [], options: [newOption(kind, 'Option A')], t: Date.now()
});
// The project a new install starts with. Sizes are starting points, since the description gives none.
const starter = () => {
  const p = newProject('tri', 'Backyard triangular pavilion');
  p.id = 'starter'; p.sizesAssumed = true;
  p.notes = 'Turn the wooded backyard corner into a covered outdoor entertainment space with a whimsical, bohemian feel. Freestanding triangular pavilion in ground-contact, pressure-treated pine on exactly three posts. The rear corner post is taller than the two front posts, so one sloped roof sends rain to the front. Patio is a modified triangle with a curved front edge. Mismatched pavers, natural stone, reclaimed brick, hanging plants, warm lighting and rustic wood furniture. Room for a bar, dining and casual entertaining, with no posts inside.';
  const fill = (o, k) => { const at = (x, y) => [x * k, y * k]; o.objects = [
    obj('bar', ...at(3.15, 8.7), 62), obj('stool', ...at(0.95, 8.1), 62), obj('stool', ...at(1.85, 9.9), 62), obj('cooler', ...at(0, 4.4)), obj('round', ...at(-2.9, 10.4)), obj('chair', -2.9 * k, 10.4 * k - 2.2, 180), obj('chair', -2.9 * k, 10.4 * k + 2.2, 0), obj('chair', -2.9 * k + 2.3, 10.4 * k, 270),
    obj('hang', -o.W / 4, o.D), obj('hang', o.W / 4, o.D), obj('hang', 0, o.D), obj('planter', -o.W / 2 - 0.3, o.D + 1.9), obj('planter', o.W / 2 + 0.3, o.D + 1.9), obj('lantern', 1.6, o.D + 4)]; };
  const a = p.options[0]; a.name = 'Compact'; fill(a, 0.96);
  const b = { ...clone(a), id: uid(), name: 'Roomier', W: 18, D: 16, Hr: 12.5, bulge: 5 }; fill(b, 1.24); b.objects.push(obj('bench', 5.6, 19.2, 0));
  p.options.push(b); return p;
};
// Read a project from a file or link. Keeps only known fields with sane values.
const num = (v, d, a, b) => typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d, str = (v, d = '', n = 4000) => typeof v === 'string' ? v.slice(0, n) : d;
const LIM = { W: [3, 60], D: [3, 60], Hr: [6, 30], Hf: [6, 30], H: [0.3, 12], oh: [0, 4], so: [0, 3], oc: [1, 2], margin: [0, 12], bulge: [0, 12], skew: [-25, 25], strings: [0, 20] };
const clean = j => {
  if (!j || typeof j !== 'object' || !KINDS[j.kind] || !Array.isArray(j.options)) throw Error('This is not a Sawhorse project');
  const p = newProject(j.kind, str(j.name, 'Project', 120)), own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const id = v => /^[\w-]{1,40}$/.test(v || '') ? v : uid(), date = v => /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v));
  p.id = id(j.id); p.place = str(j.place, p.place, 120); p.notes = str(j.notes); if (date(j.start)) p.start = j.start; p.sizesAssumed = !!j.sizesAssumed;
  for (const [k, a, b] of [['hours', 1, 80], ['tax', 0, 20], ['cont', 0, 60], ['permitDays', 0, 400]]) p[k] = num(j[k], p[k], a, b);
  p.budget = j.budget == null ? null : num(j.budget, null, 0, 1e8); p.t = num(j.t, p.t, 0, 1e15);
  const s = j.site || {}; for (const [k, a, b] of [['zl', -120, 120], ['zr', -120, 120], ['zf', -120, 120], ['fall', 1, 5], ['run', 1, 1000], ['rain', 0.5, 20]]) p.site[k] = num(s[k], p.site[k], a, b);
  p.site.measured = !!s.measured; p.site.runMeasured = !!s.runMeasured; if (['front', 'rear', 'left', 'right', 'auto'].includes(s.dir)) p.site.dir = s.dir; if (['none', 'front', 'rear', 'left', 'right'].includes(s.house)) p.site.house = s.house; p.site.bank = !!s.bank; p.site.raise = num(s.raise, 0, -24, 24); if (Array.isArray(s.spots)) p.site.spots = s.spots.filter(q => q && [q.x, q.y, q.z].every(Number.isFinite)).slice(0, 60).map(q => ({ x: num(q.x, 0, -500, 500), y: num(q.y, 0, -500, 500), z: num(q.z, 0, -15, 15), ...(q.mine ? { mine: true } : {}) }));
  for (const [k, v] of Object.entries(j.prices || {})) if (/^[\w.]{1,40}$/.test(k) && k !== '__proto__' && v && typeof v.p === 'number' && v.p >= 0 && isFinite(v.p)) p.prices[k] = { p: v.p, seen: date(v.seen) ? v.seen : p.start, src: str(v.src, '', 120) };
  for (const k of Object.keys(j.done || {})) if (/^\w{1,20}$/.test(k) && k !== '__proto__') p.done[k] = !!j.done[k];
  for (const k of Object.keys(TRADES)) if (j.hire && ['pro', 'diy'].includes(j.hire[k])) p.hire[k] = j.hire[k];
  const fr = q => Array.isArray(q) && q.length === 2 && q.every(v => Number.isFinite(v) && Math.abs(v) < 5), few = (a, n) => Array.isArray(a) && a.length <= n && a.every(fr);
  const extra = f => { const r = f.ref, x = {}; if (r && ['corner', 'up'].includes(r.m) && few(r.pts, 3) && r.pts.length === (r.m === 'up' ? 2 : 3)) { x.ref = { m: r.m, pts: r.pts }; for (const [k, a, b] of [['l', 1, 300], ['r', 1, 300], ['c', 1, 400], ['h', 0.5, 60], ['eye', 1, 30], ['x', -200, 200], ['y', -200, 200], ['rot', -360, 360]]) x.ref[k] = num(r[k], 0, a, b); } if (f.lens) x.lens = num(f.lens, 26, 5, 400); if (f.f35) x.f35 = num(f.f35, 26, 5, 400); if (Array.isArray(f.lev)) x.lev = f.lev.filter(q => q && few([q.g, q.s], 2)).slice(0, 60).map(q => ({ g: q.g, s: q.s })); return x; };
  p.photos = (Array.isArray(j.photos) ? j.photos : []).filter(f => f && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(f.src || '')).slice(0, 40).map(f => ({ id: id(f.id), src: f.src, name: str(f.name, 'Photo', 120), w: num(f.w, 4, 1, 2e4), h: num(f.h, 3, 1, 2e4), ...(f.cal && Array.isArray(f.cal.pts) && f.cal.pts.length === 4 && f.cal.pts.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite)) ? { cal: { pts: f.cal.pts, w: num(f.cal.w, 8, 0.5, 200), d: num(f.cal.d, 8, 0.5, 200), x: num(f.cal.x, 0, -200, 200), y: num(f.cal.y, 0, -200, 200), rot: num(f.cal.rot, 0, -360, 360), ...(f.cal.f > 0 ? { f: num(f.cal.f, 1000, 50, 1e5) } : {}) } } : {}), ...extra(f) }));
  const sp = j.space; if (sp && Array.isArray(sp.P) && sp.P.length > 2 && sp.P.length <= 60 && sp.P.every(q => Array.isArray(q) && q.length === 2 && q.every(v => Number.isFinite(v) && Math.abs(v) <= 500)) && area(sp.P) >= 1) p.space = { src: sp.src === 'photo' ? 'photo' : 'tape', P: sp.P, form: ['box', 'sides'].includes(sp.form) ? sp.form : 'corner', left: num(sp.left, 15, 1, 300), right: num(sp.right, 16, 1, 300), across: num(sp.across, 20, 1, 400), curve: num(sp.curve, 0, 0, 100), depth: num(sp.depth, 16, 1, 300), width: num(sp.width, 20, 1, 300), mark: num(sp.mark, 10, 2.1, 13.9) };
  const os = j.options.filter(o => o && KINDS[o.kind]).slice(0, 12).map(o => { const n = newOption(o.kind, str(o.name, 'Option', 80)); n.id = id(o.id);
    for (const k of Object.keys(LIM)) if (k in n) n[k] = num(o[k], n[k], ...LIM[k]);
    if (['metal', 'galv', 'poly', 'open'].includes(o.roof)) n.roof = o.roof; for (const k of ['gutter', 'patio']) if (typeof o[k] === 'boolean' && k in n) n[k] = o[k];
    if (n.kind === 'tri') n.skew = clamp(n.skew, 1 - n.W / 2, n.W / 2 - 1);
    if (o.mix && n.mix) for (const k of ['step', 'flag', 'brick']) n.mix[k] = num(o.mix[k], 0, 0, 100);
    n.objects = (Array.isArray(o.objects) ? o.objects : []).filter(q => q && own(OBJECTS, q.t)).slice(0, 300).map(q => ({ id: id(q.id), t: q.t, x: num(q.x, 0, -200, 200), y: num(q.y, 0, -200, 200), rot: num(q.rot, 0, -360, 360), ...(q.w ? { w: num(q.w, 1, 0.1, 60) } : {}), ...(q.d ? { d: num(q.d, 1, 0.1, 60) } : {}), ...(q.h ? { h: num(q.h, 1, 0.02, 90) } : {}), ...(q.label ? { label: str(q.label, '', 60) } : {}) }));
    const a = o.at; if (a && ['x', 'y', 'rot'].every(k => Number.isFinite(a[k]))) n.at = { x: num(a.x, 0, -500, 500), y: num(a.y, 0, -500, 500), rot: num(a.rot, 0, -720, 720) }; if (o.fit) n.fit = { on: !!o.fit.on, gap: num(o.fit.gap, 0.5, 0, 10), lim: LIMITS[o.fit.lim] ? String(o.fit.lim) : '16', held: !!o.fit.held, follow: !!o.fit.follow }; if (Array.isArray(o.free) && o.free.length > 2 && o.free.length <= 60 && o.free.every(q => Array.isArray(q) && q.length === 2 && q.every(v => Number.isFinite(v) && Math.abs(v) <= 500)) && area(o.free) >= 1) n.free = o.free;
    if (o.trim && typeof o.trim === 'object') { n.trim = trim({}); for (const k of Object.keys(TRIM)) if (own(TRIM[k], o.trim[k])) n.trim[k] = o.trim[k]; for (const k of ['curtain', 'led', 'sconce', 'ceil']) n.trim[k] = !!o.trim[k]; }
    if (o.shot && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(o.shot)) n.shot = o.shot; return n; });
  if (!os.length) throw Error('This project has no design in it'); p.options = os; return p;
};
const size = q => { const o = OBJECTS[q.t]; return { w: q.w || o.w, d: q.d || o.d, h: q.h || o.h, z: o.z || 0 }; };

/* ---------- Geometry ---------- */
const area = P => Math.abs(sum(P, (p => { let i = 0; return a => { const b = P[++i % P.length]; return a[0] * b[1] - b[0] * a[1]; }; })())) / 2;
const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
// The triangle, pushed out by `side` along both long edges and by `front` at the front.
// The rear corner can sit off center: k is how far the middle of the front is to the right of it.
const triangle = (W, D, side, front, k = 0) => { const a = k - W / 2, b = k + W / 2, La = Math.hypot(a, D), Lb = Math.hypot(b, D), ya = -side * (La + Lb) / W, xa = (b * ya + side * Lb) / D, yf = D + front; return { ya, yf, x0: (a * yf - side * La) / D, x1: (b * yf + side * Lb) / D, P: [[xa, ya], [(b * yf + side * Lb) / D, yf], [(a * yf - side * La) / D, yf]] }; };
const ends = o => { const k = o.kind === 'tri' ? o.skew || 0 : 0; return [k - o.W / 2, k + o.W / 2]; };
const sides = o => ends(o).map(x => Math.hypot(x, o.D));
// Width, depth and offset from the left side, right side and the distance between their ends.
const fromSides = (l, r, w) => { const b = (w * w + r * r - l * l) / (2 * w), d = r * r - b * b; return l > 0 && r > 0 && d > 9 && b > 0.6 && w - b > 0.6 ? { W: w, D: Math.sqrt(d), skew: b - w / 2 } : null; };
const bow = (x0, x1, yf, b, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const t = 1 - 2 * i / n; return [(x0 + x1) / 2 + (x1 - x0) / 2 * t, yf + b * (1 - t * t)]; });
const patioPoly = o => {
  if (!o.patio) return null; if (o.free) { const xs = o.free.map(q => q[0]), ys = o.free.map(q => q[1]); return { P: o.free, x0: Math.min(...xs), x1: Math.max(...xs), xf: Math.max(...xs.map(Math.abs)), yf: Math.max(...ys), ya: Math.min(...ys), b: 0 }; }
  const m = o.margin || 0, b = o.bulge || 0;
  if (o.kind === 'tri') { const t = triangle(o.W, o.D, m, m, o.skew); return { P: [t.P[0], ...bow(t.x0, t.x1, t.yf, b)], x0: t.x0, x1: t.x1, xf: Math.max(-t.x0, t.x1), yf: t.yf, ya: t.ya, b }; }
  const xf = o.W / 2 + m, yf = o.D + m; return { P: [[-xf, -m], [xf, -m], ...bow(-xf, xf, yf, b)], x0: -xf, x1: xf, xf, yf, ya: -m, b };
};
const roofPoly = o => !isPav(o) ? null : o.kind === 'tri' ? triangle(o.W, o.D, o.so, o.oh, o.skew).P : [[-o.W / 2 - o.so, -o.oh], [o.W / 2 + o.so, -o.oh], [o.W / 2 + o.so, o.D + o.oh], [-o.W / 2 - o.so, o.D + o.oh]];
const slope = o => (o.Hr - o.Hf) / o.D, roofZ = (o, y) => o.Hr - slope(o) * y;
const pack = (pieces, stock) => { const bins = []; for (const L of [...pieces].sort((a, b) => b - a)) { let need = L; while (need > stock + 1e-6) { bins.push(0); need -= stock - 1; } const i = bins.findIndex(x => x >= need - 1e-6); if (i < 0) bins.push(stock - need); else bins[i] -= need; } return bins.length; };
const corners = q => { const s = size(q), a = q.rot * Math.PI / 180, c = Math.cos(a), n = Math.sin(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const u = i * s.w / 2, v = j * s.d / 2; return [q.x + u * c - v * n, q.y + u * n + v * c]; }); };
// An L-shaped sofa takes up two boxes, not one.
const boxes = q => { if (q.t !== 'sectional') return [q]; const s = size(q), w = 2.7, a = turn(0, (w - s.d) / 2, q.rot), b = turn((w - s.w) / 2, w / 2, q.rot); return [{ t: 'chair', x: q.x + a[0], y: q.y + a[1], rot: q.rot, w: s.w, d: w }, { t: 'chair', x: q.x + b[0], y: q.y + b[1], rot: q.rot, w, d: s.d - w }]; };
const overlap = (a, b) => boxes(a).some(p => boxes(b).some(q => hitBox(p, q)));
const hitBox = (a, b) => { const A = corners(a), B = corners(b); for (const P of [A, B]) for (let i = 0; i < 2; i++) { const e = [P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]], l = Math.hypot(...e), pr = Q => Q.map(p => (p[0] * e[0] + p[1] * e[1]) / l), x = pr(A), y = pr(B); if (Math.min(...x) >= Math.max(...y) - 0.05 || Math.min(...y) >= Math.max(...x) - 0.05) return false; } return true; };
// Where the front of the patio sits on the center line.
const frontAt = (P, d) => { let m = -Infinity; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[j], [bx, by] = P[i]; if ((ax > 0) !== (bx > 0)) m = Math.max(m, ay + (by - ay) * ax / (ax - bx)); } return isFinite(m) ? m : d; };
const floorPoly = o => isRoom(o) || o.kind === 'deck' ? [[-o.W / 2, 0], [o.W / 2, 0], [o.W / 2, o.D], [-o.W / 2, o.D]] : (patioPoly(o) || { P: roofPoly(o) }).P;

/* ---------- Finishes ---------- */
const TRIM = { stain: { natural: 'Natural pine', cedar: 'Cedar', walnut: 'Walnut', black: 'Charcoal' }, screens: { none: 'None', open: 'Rolled up', half: 'Half down', closed: 'Down' }, pave: { grid: 'Rows', wild: 'Irregular' }, edge: { none: 'Plain', stone: 'Stone', gravel: 'River rock' } };
const trim = o => ({ stain: 'natural', screens: 'none', pave: 'grid', edge: 'none', curtain: false, led: false, sconce: false, ceil: false, ...(o.trim || {}) });
// Irregular paving that repeats every 8 ft: a jittered grid cut into cells. Shared by the plan and the 3D view.
const flagstones = (mix, n = 6) => { let sd = 41; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647, g = 8 / n, S = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) S.push({ i, j, x: (i + 0.15 + rnd() * 0.7) * g, y: (j + 0.15 + rnd() * 0.7) * g, r: rnd(), c: rnd() }); const t = (mix.step + mix.flag + mix.brick) || 1, out = [];
  for (const s of S) { let P = [[s.x - 3, s.y - 3], [s.x + 3, s.y - 3], [s.x + 3, s.y + 3], [s.x - 3, s.y + 3]]; for (const q of S) for (const a of [-8, 0, 8]) for (const b of [-8, 0, 8]) { const x = q.x + a, y = q.y + b, dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy); if (d < 1e-9 || d > 6) continue; const lim = d / 2 - 0.045, nx = dx / d, ny = dy / d, N = []; for (let i = 0; i < P.length; i++) { const A = P[i], B = P[(i + 1) % P.length], u = (A[0] - s.x) * nx + (A[1] - s.y) * ny - lim, v = (B[0] - s.x) * nx + (B[1] - s.y) * ny - lim; if (u <= 0) N.push(A); if ((u < 0 && v > 0) || (u > 0 && v < 0)) { const k = u / (u - v); N.push([A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k]); } } P = N; if (P.length < 3) break; } if (P.length > 2) out.push({ P, c: s.c, kind: s.r * t < mix.brick ? 'brick' : s.r * t < mix.brick + mix.flag ? 'flag' : 'step', x: s.x, y: s.y }); } return out; };

/* ---------- The space, and filling it ---------- */
// The space is a polygon on the ground. Each option sits in it at o.at, so one traced space works for every option.
const turn = (x, y, d) => { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };
const toSite = (at, x, y) => { const q = turn(x, y, at ? at.rot : 0); return at ? [q[0] + at.x, q[1] + at.y] : q; }, toPlan = (at, x, y) => at ? turn(x - at.x, y - at.y, -at.rot) : [x, y];
const spaceIn = (p, o) => p.space ? p.space.P.map(q => toPlan(o.at, ...q)) : null, calIn = (cal, o) => { if (!o.at) return cal; const [x, y] = toPlan(o.at, cal.x, cal.y); return { ...cal, x, y, rot: cal.rot - o.at.rot }; };
// A corner from three tape measurements. `mark` is the distance between a point 6 ft along one side and 8 ft along the other.
const cornerSpace = (depth, width, mark) => { const c = (36 + 64 - mark * mark) / 96; if (!(Math.abs(c) < 0.985)) return null; const t = Math.tan(Math.acos(c) / 2), w = width / 2; return t * depth <= w ? [[0, 0], [t * depth, depth], [-t * depth, depth]] : [[0, 0], [w, w / t], [w, depth], [-w, depth], [-w, w / t]]; };
const boxSpace = (w, d) => [[-w / 2, 0], [w / 2, 0], [w / 2, d], [-w / 2, d]];
const sidesSpace = (l, r, w, b) => { const g = fromSides(l, r, w); return g && { ...g, P: [[0, 0], ...bow(g.skew - w / 2, g.skew + w / 2, g.D, b)] }; };
// True when part of Q is clearly outside S.
const sticksOut = (S, Q) => Q.some((a, i) => { const b = Q[(i + 1) % Q.length]; return [0, 0.25, 0.5, 0.75].some(t => { const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; return !inside(S, x, y) && edgeGap(S, x, y) > 0.1; }); });
const edgeGap = (P, x, y) => { let m = Infinity; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[j], dx = P[i][0] - ax, dy = P[i][1] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
const within = (S, Q, gap) => { for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) { const [ax, ay] = Q[j], [bx, by] = Q[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.75)); for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n; if (!inside(S, x, y) || (gap && edgeGap(S, x, y) < gap - 1e-6)) return false; } } for (const [x, y] of S) if (inside(Q, x, y)) return false; return true; };
// The space pulled in by `gap` on every side.
const inset = (S, gap) => { if (!gap) return S.map(q => q.slice()); const n = S.length, sg = sum(S.map((a, i) => { const b = S[(i + 1) % n]; return a[0] * b[1] - b[0] * a[1]; })) > 0 ? 1 : -1, E = S.map((a, i) => { const b = S[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], nx = -d[1] * sg, ny = d[0] * sg; return { p: [a[0] + nx * gap, a[1] + ny * gap], d, n: [nx, ny] }; });
  const Q = E.map((e, i) => { const q = E[(i + n - 1) % n], k = q.d[0] * e.d[1] - q.d[1] * e.d[0]; if (Math.abs(k) < 0.03) return e.p.slice(); const t = ((e.p[0] - q.p[0]) * e.d[1] - (e.p[1] - q.p[1]) * e.d[0]) / k; return [q.p[0] + q.d[0] * t, q.p[1] + q.d[1] * t]; });
  if (within(S, Q, gap * 0.9)) return Q; const c = [sum(S, a => a[0]) / n, sum(S, a => a[1]) / n]; for (let k = 0.98; k > 0.1; k -= 0.02) { const R = S.map(([x, y]) => [c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k]); if (within(S, R, gap * 0.9)) return R; } return null; };
const LIMITS = { 16: '16 ft boards', 20: '20 ft boards', any: 'Any size, with an engineered beam' };
const canBuild = (o, lim) => { if (o.kind === 'deck') { const d = deckFrame(o); return d.joist.ok && d.beam.ok; } const f = frame(o); if (!f) return true; if (!f.rafter.ok) return false; return lim === 'any' || (f.beams.every(b => b.ok && b.stock && b.stock <= +lim) && Math.max(...f.rafters.map(r => r.len)) <= +lim); };
// Carry the furniture along when the size changes, and keep it on the floor.
const settle = (o, z) => o.objects.map(q => { let x = q.x * z.W / o.W, y = q.y > o.D ? z.D + q.y - o.D : q.y * z.D / o.D; const F = floorPoly(z), my = z.D * 0.6, r = v => Math.round(v * 4) / 4; for (let i = 0; i < 30 && !inside(F, r(x), r(y)) && !OBJECTS[q.t].site; i++) { x -= x * 0.12; y += (my - y) * 0.12; } return { ...q, x: r(x), y: r(y) }; });
const fill = (p, o) => {
  if (isRoom(o) || !p.space) return null; const S = p.space.P, fit = o.fit || { gap: 0.5, lim: '16', follow: true }, follow = !!(fit.follow && o.patio), ring = follow ? inset(S, fit.gap) : null, pav = isPav(o), patio = !!o.patio, sl = pav ? Math.max(slope(o), 0.26) : 0; let sd = 12345; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647 * 2 - 1;
  if (follow && !ring) return null; const r2 = v => Math.round(v * 100) / 100;
  if (follow && !pav) { const xs = ring.map(a => a[0]), ys = ring.map(a => a[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), at = { x: (x0 + Math.max(...xs)) / 2, y: y0, rot: 0 }, z = { ...o, W: Math.max(...xs) - x0, D: Math.max(...ys) - y0, at, free: ring.map(q => toPlan(at, ...q).map(r2)), fit: { ...fit, held: false } }; const a = area(z.free); return { o: { ...z, objects: settle(o, z) }, space: area(S), floor: a, roof: 0, share: a / area(S), held: false }; }
  const curved = patio && o.bulge > 0 && !follow, lowB = w => curved ? Math.max(1, Math.floor(w * 0.12 * 4) / 4) : 0; // A curved front stays curved.
  const tri = o.kind === 'tri', shape = v => { const z = { ...o, ...(tri ? { skew: v[7] } : {}), W: v[0], D: v[1], objects: [], at: { x: v[2], y: v[3], rot: v[4] } }; delete z.free; if (pav) { z.Hr = Math.min(30, Math.ceil((o.Hf + sl * v[1]) * 12 - 1e-6) / 12); if (patio && !follow) z.margin = v[5]; } if (patio && !follow) z.bulge = v[6]; return z; };
  const ok = v => { if (Math.abs(v[7]) > v[0] * 0.3 || v[0] < 6 || v[0] > 40 || v[1] < 5 || v[1] > 40 || v[5] < (pav ? 1 : 0) || v[5] > 4 || v[6] < lowB(v[0]) - 1e-9 || v[6] > 6 || v[6] > v[0] * 0.3) return false; if (pav && (v[0] / v[1] > 2.6 || v[0] / v[1] < 0.6)) return false; const z = shape(v), put = P => P.map(q => toSite(z.at, ...q)); if (follow) { const B = o.kind === 'tri' ? [[0, 0], [ends(z)[1], z.D], [ends(z)[0], z.D]] : [[-z.W / 2, 0], [z.W / 2, 0], [z.W / 2, z.D], [-z.W / 2, z.D]]; if (!within(ring, put(B), 0.5)) return false; } else if (!within(S, put(floorPoly(z)), fit.gap)) return false; if (pav && !within(S, put(roofPoly(z)), 0)) return false; return canBuild(z, fit.lim); };
  const score = v => { const z = shape(v); if (follow) return area(roofPoly(z)); const a = area(floorPoly(z)); return pav ? a + 2 * area(roofPoly(z)) : a; }; // Covered floor counts for more than open patio.
  const xs = S.map(a => a[0]), ys = S.map(a => a[1]), bx = [Math.min(...xs), Math.max(...xs)], by = [Math.min(...ys), Math.max(...ys)], big = Math.max(bx[1] - bx[0], by[1] - by[0]), square = p.space.src === 'tape', now = o.at || { x: 0, y: 0, rot: 0 }; let best = null;
  const seeds = []; for (const r of square ? [0] : [0, -12, 12, -25, 25]) for (let i = 1; i < 6; i++) for (let j = 0; j < 6; j++) seeds.push([6, 5, bx[0] + (bx[1] - bx[0]) * i / 6, by[0] + (by[1] - by[0]) * j / 7, now.rot + r, pav && patio ? 1 : 0, lowB(6), 0]);
  const live = seeds.filter(ok).map(v => ({ v, s: score(v) })), run = (q, n, big2) => { let st = big2; for (let i = 0; i < n; i++) { const w = q.v.slice(), k = st * (0.2 + Math.abs(rnd())); w[0] += rnd() * k * 2; w[1] += rnd() * k * 2; w[2] += rnd() * k; w[3] += rnd() * k; if (!square) w[4] += rnd() * k * 3; if (pav && patio) w[5] += rnd() * k * 0.6; if (patio && (o.kind === 'tri' || o.bulge > 0)) w[6] += rnd() * k; if (tri) w[7] += rnd() * k; if (i % 4 === 0) { const a = Math.floor((rnd() + 1) * 4); for (let b = 0; b < 8; b++) if (b !== a) w[b] = q.v[b]; } w[5] = clamp(w[5], pav ? 1 : 0, pav && patio ? 4 : 0); w[6] = Math.max(lowB(w[0]), w[6]); const s = score(w); if (s > q.s && ok(w)) { q.v = w; q.s = s; } if (i % 60 === 59) st = Math.max(0.06, st * 0.86); } return q; };
  for (const q of live) run(q, 120, big / 8); live.sort((a, b) => b.s - a.s); for (const q of live.slice(0, 10)) { run(q, 1500, big / 10); if (!best || q.s > best.s) best = q; } if (!best) return null; run(best, 900, 1);
  // Round to sizes you can mark with a tape, keeping the largest rounding that still fits.
  const R = (v, s) => Math.floor(v / s + 1e-6) * s; let v = null; for (let c = 0; c < 8 && !v; c++) for (const [dx, dy] of [[0, 0], [0, 0.1], [0, -0.1], [0.1, 0], [-0.1, 0]]) { const b = best.v, w = [R(b[0], 0.25) - 0.25 * c, R(b[1], 0.25) - 0.25 * c, b[2] + dx, b[3] + dy, Math.round(b[4] * 10) / 10, R(b[5], 0.25), R(b[6], 0.25), Math.round(b[7] * 8) / 8]; w[5] = Math.max(pav ? 1 : 0, w[5]); w[6] = Math.max(lowB(w[0]), w[6]); if (ok(w)) { v = w; break; } } if (!v) v = best.v;
  const z = shape(v); if (follow) z.free = ring.map(q => toPlan(z.at, ...q).map(r2)); const a0 = area(S), a1 = area(floorPoly(z)), wide = shape([v[0] + 0.5, ...v.slice(1)]), deep = shape([v[0], v[1] + 0.5, ...v.slice(2)]), held = pav && (!canBuild(wide, fit.lim) || !canBuild(deep, fit.lim));
  return { o: { ...z, objects: settle(o, z), fit: { ...fit, held } }, space: a0, floor: a1, roof: pav ? area(roofPoly(z)) : 0, share: a1 / a0, held };
};
const refill = p => p.options.map((o, i) => { if (!o.fit || !o.fit.on || isRoom(o)) return null; const r = fill(p, o); if (!r) return o.name; p.options[i] = { ...r.o }; return null; }).filter(Boolean);

/* ---------- Framing. A screening check with published No. 2 Southern Pine values, not an engineered design. ---------- */
const LUM = { '2x6': { Fb: 1000, S: 7.56, I: 20.8, A: 8.25, d: 5.5 }, '2x8': { Fb: 925, S: 13.14, I: 47.63, A: 10.88, d: 7.25 }, '2x10': { Fb: 800, S: 21.39, I: 98.93, A: 13.88, d: 9.25 }, '2x12': { Fb: 750, S: 31.64, I: 178, A: 16.88, d: 11.25 } };
const LIVE = 20, DEAD = 8, UPLIFT = 20, SOIL = 1500;
const stress = (k, n, M, V, k5, Cd, Cr) => { const b = LUM[k], fb = M * 12 / (n * b.S) / (b.Fb * Cd * Cr), fv = 1.5 * V / (n * b.A) / (175 * 0.97 * Cd), df = k5 / (1.4e6 * 0.9 * n * b.I); return { k, ply: n, bend: fb, shear: fv, defl: df, use: Math.max(fb, fv, df) }; };
// k5: deflection times E·I, divided by the allowed deflection.
const pick = (M, V, k5, list, Cd = 1.25, Cr = 1) => { let last; for (const [k, n] of list) { last = stress(k, n, M, V, k5, Cd, Cr); if (last.use <= 1) return { ...last, ok: true }; } return { ...last, ok: false }; };
const uni = (w, L, lim = 240) => ({ M: w * L * L / 8, V: w * L / 2, k5: 5 / 384 * w / 12 * (L * 12) ** 4 / (L * 12 / lim) });
const SINGLE = [['2x6', 1], ['2x8', 1], ['2x10', 1], ['2x12', 1]], BEAM = [['2x8', 2], ['2x10', 2], ['2x12', 2], ['2x12', 3]];
const frame = o => {
  if (!isPav(o)) return null;
  const s = slope(o), k = Math.sqrt(1 + s * s), q = LIVE + DEAD, W = o.W, D = o.D, [xl, xr] = ends(o), far = Math.max(-xl, xr), rafters = [], tri = o.kind === 'tri', R = roofPoly(o);
  if (tri) for (let i = Math.ceil((xl + 0.6) / o.oc); i * o.oc <= xr - 0.6; i++) { const x = i * o.oc; rafters.push({ x, y0: (x < 0 ? x / xl : x / xr) * D, y1: D + o.oh }); }
  else { const n = Math.ceil(W / o.oc); for (let i = 0; i <= n; i++) rafters.push({ x: -W / 2 + W * i / n, y0: -o.oh, y1: D + o.oh }); }
  for (const r of rafters) r.len = (r.y1 - r.y0) * k; rafters.sort((a, b) => a.x - b.x);
  const u = uni(q * o.oc, D), rafter = { ...pick(u.M, u.V, u.k5, SINGLE, 1.25, 1.15), span: D };
  const beams = [], A = tri ? W * D / 2 : W * D;
  if (tri) {
    const wT = q * D / 2, wU = q * o.oh, u2 = uni(wU, W), M = wT * W * W / 12 + u2.M, V = wT * W / 4 + u2.V, k5 = wT / 12 * (W * 12) ** 4 / 120 / (W * 12 / 240) + u2.k5;
    beams.push({ id: 'front', n: 'Front beam', span: W, len: W + 1.5, load: 2 * V, ...pick(M, V, k5, BEAM) });
    const L = Math.hypot(far, D), P = q * far * D / 4, Ls = Math.hypot(L, o.Hr - o.Hf);
    beams.push({ id: 'side', n: 'Side beams', count: 2, span: L, len: Ls + 1, load: P, ...pick(0.1283 * P * L, 2 * P / 3, 0.01304 * P * 1728 * L ** 3 / (L * 12 / 240), BEAM) });
  } else for (const [id, n] of [['front', 'Front beam'], ['rear', 'Rear beam']]) { const u3 = uni(q * (D / 2 + o.oh), W); beams.push({ id, n, span: W, len: W + 1.5, load: 2 * u3.V, ...pick(u3.M, u3.V, u3.k5, BEAM) }); }
  for (const b of beams) b.stock = b.len <= 16 ? 16 : b.len <= 20 ? 20 : 0;
  const posts = tri ? [{ id: 'Rear', x: 0, y: 0, h: o.Hr }, { id: 'Front left', x: xl, y: D, h: o.Hf }, { id: 'Front right', x: xr, y: D, h: o.Hf }]
    : [{ id: 'Rear left', x: -W / 2, y: 0, h: o.Hr }, { id: 'Rear right', x: W / 2, y: 0, h: o.Hr }, { id: 'Front left', x: -W / 2, y: D, h: o.Hf }, { id: 'Front right', x: W / 2, y: D, h: o.Hf }];
  const ra = area(R);
  posts.forEach((p, i) => { const down = tri ? (i ? beams[0].load / 2 + beams[1].load / 3 : beams[1].load * 4 / 3) : beams[0].load / 2;
    p.load = down; p.up = Math.max(0, down / q * (UPLIFT - 0.6 * DEAD)); p.cut = p.h - LUM[beams[i || !tri ? 0 : 1].k].d / 12;
    p.dia = [12, 16, 18, 24, 30, 36].find(d => { const a = Math.PI * (d / 24) ** 2; return down / a <= SOIL && a * 3 * 145 * 0.9 >= p.up; }) || 36; p.deep = 3; p.bags = Math.ceil(Math.PI * (p.dia / 24) ** 2 * p.deep / 0.6); });
  return { s, k, pitch: s * 12, rafters, rafter, beams, posts, roof: ra * k, plan: ra, A, braces: posts.length * 2 };
};
const deckFrame = o => {
  if (o.kind !== 'deck') return null; const bays = Math.ceil(o.D / 10), span = o.D / bays, q = 50, rows = bays + 1, cols = Math.ceil(o.W / 7) + 1, bs = o.W / (cols - 1), j = uni(q * 4 / 3, span, 360), b = uni(q * span, bs, 360), posts = [];
  for (let i = 0; i < rows; i++) for (let c = 0; c < cols; c++) posts.push({ id: 'P' + (posts.length + 1), x: -o.W / 2 + bs * c, y: span * i, h: o.H, dia: 16, deep: 2 });
  return { joist: { ...pick(j.M, j.V, j.k5, SINGLE.slice(1), 1, 1.15), span }, beam: { ...pick(b.M, b.V, b.k5, BEAM, 1), span: bs }, posts, rows, joists: Math.ceil(o.W * 12 / 16) + 1, A: o.W * o.D };
};

/* ---------- Ground, water and power ---------- */
const DEPTH = 7 / 12; // 4 in base, 1 in sand, 2 in stone
// Ground height in feet at any point of the plan. Tapped spots win over the three typed heights.
const ground = (p, o) => {
  const s = p.site, [xl, xr] = ends(o), S = (s.spots || []).map(q => [...toPlan(o.at, q.x, q.y), q.z]);
  if (S.length >= 3) { const n = S.length, mx = sum(S, q => q[0]) / n, my = sum(S, q => q[1]) / n, mz = sum(S, q => q[2]) / n; let xx = 1e-6, yy = 1e-6, xy = 0, xz = 0, yz = 0; for (const [x, y, z] of S) { const a = x - mx, b = y - my, c = z - mz; xx += a * a; yy += b * b; xy += a * b; xz += a * c; yz += b * c; } const d = xx * yy - xy * xy, flat = d < 0.02 * xx * yy, sx = flat ? 0 : (xz * yy - yz * xy) / d, sy = flat ? 0 : (yz * xx - xz * xy) / d, pl = (x, y) => mz + sx * (x - mx) + sy * (y - my), e = S.map(q => q[2] - pl(q[0], q[1]));
    return { sx, sy, z: (x, y) => { let a = 0, b = 0.02; for (let i = 0; i < n; i++) { const w = 1 / ((x - S[i][0]) ** 2 + (y - S[i][1]) ** 2 + 0.05); a += w * e[i]; b += w; } return pl(x, y) + a / b; } }; }
  const sx = (s.zf - s.zl) / 12 / o.W, sy = ((s.zl - s.zr) / 12 - sx * xl) / o.D; return { sx, sy, z: (x, y) => s.zr / 12 + sx * x + sy * y };
};
const grade = (p, o) => {
  const P = patioPoly(o); if (!P) return null; const s = p.site, W = o.W, D = o.D;
  // Ground from three measured spots: rear middle, front left, front right (inches).
  const G = ground(p, o), z = G.z, f = s.fall / 100, way = d => (x, y) => d === 'front' ? f * y : d === 'rear' ? -f * y : d === 'right' ? f * x : -f * x;
  const pts = [], st = 0.5; for (let y = P.ya; y < P.yf + P.b; y += st) for (let x = P.x0; x < P.x1; x += st) if (inside(P.P, x + st / 2, y + st / 2)) pts.push([x + st / 2, y + st / 2]);
  // The best way to drain moves the least soil without sending water to the house, or back into a bank.
  const work = d => { const w = way(d), v = pts.map(([x, y]) => z(x, y) + w(x, y)), m = sum(v) / v.length; return sum(v, a => Math.abs(a - m)) / v.length + (d === s.house ? 1e6 : 0) + (d === 'rear' && s.bank ? 1e5 : 0) + { front: 0, left: 0.001, right: 0.001, rear: 0.01 }[d]; }, dir = s.dir === 'auto' ? ['front', 'left', 'right', 'rear'].sort((a, b) => work(a) - work(b))[0] : s.dir, fall = way(dir);
  // Finished height that leaves the patio sitting, on average, one inch above the ground around it.
  const z0 = sum(pts, ([x, y]) => z(x, y) + fall(x, y)) / pts.length + (1 + (s.raise || 0)) / 12, fin = (x, y) => z0 - fall(x, y);
  let cut = 0, fill = 0; for (const [x, y] of pts) { const d = z(x, y) - (fin(x, y) - DEPTH); if (d > 0) cut += d * st * st; else fill -= d * st * st; }
  const spots = [['Rear', 0, 0], ['Front left', ends(o)[0], D], ['Front right', ends(o)[1], D], ['Front edge', 0, frontAt(P.P, P.yf + P.b)]].map(([n, x, y]) => ({ n, x, y, now: z(x, y) * 12, fin: fin(x, y) * 12 }));
  const cells = [], cs = Math.max(2, Math.ceil(Math.sqrt(pts.length * st * st / 45))); for (let y = P.ya; y < P.yf + P.b; y += cs) for (let x = P.x0; x < P.x1; x += cs) { const cx = x + cs / 2, cy = y + cs / 2; if (inside(P.P, cx, cy)) cells.push({ x: cx, y: cy, s: cs, dig: (z(cx, cy) - (fin(cx, cy) - DEPTH)) * 12 }); }
  const deep = Math.max(0, ...cells.map(c => -c.dig)), bank = s.bank ? (o.kind === 'tri' ? sum(sides(o)) : W + 2) : 0;
  return { area: area(P.P), cut: cut / 27, fill: fill / 27, spots, cells, deep, dir, bank, z, fin, uphill: G.sy * 100 * -1, tapped: (s.spots || []).length >= 3 ? s.spots.map(q => { const [x, y] = toPlan(o.at, q.x, q.y); return { x, y, now: q.z * 12, fin: fin(x, y) * 12, dig: (q.z - (fin(x, y) - DEPTH)) * 12, in: inside(P.P, x, y) }; }) : [], poly: P, natural: Math.hypot(G.sx, G.sy) * 100, edge: sum(P.P, (i => a => { const b = P.P[++i % P.P.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]); })(0)) };
};
const water = (p, o) => {
  const f = frame(o); if (!f) return null; const P = patioPoly(o), drip = o.D + o.oh, edge = P ? frontAt(P.P, P.yf + P.b) : 0, gpm = f.plan * p.site.rain / 96.23;
  return { gpm, gallonsYear: f.plan * 48.1 * 0.6234, inch: f.plan / 12 * 7.48, trench: f.plan / 12 / 0.4, drip, edge, onPatio: !!P && drip < edge, downspouts: Math.max(1, Math.ceil(f.plan * p.site.rain / 7.76 / 930)) };
};
const FIX = { sink36: ['Kitchen sink', 2, '1-1/2 in', 'Hot and cold 1/2 in'], dish: ['Dishwasher', 2, 'Through sink drain', 'Hot 1/2 in'], vanity: ['Bathroom sink', 1, '1-1/4 in', 'Hot and cold 1/2 in'], toilet: ['Toilet', 3, '3 in', 'Cold 1/2 in'], tub: ['Bathtub', 2, '1-1/2 in', 'Hot and cold 1/2 in'], shower: ['Shower', 2, '2 in', 'Hot and cold 1/2 in'], barsink: ['Bar sink', 1, '1-1/2 in', 'Cold 1/2 in'] };
const plumbing = o => o.objects.filter(q => FIX[q.t]).map(q => ({ id: q.id, n: FIX[q.t][0], dfu: FIX[q.t][1], drain: FIX[q.t][2], supply: FIX[q.t][3], q }));
const OHM = { 12: 1.93, 10: 1.21, 8: 0.764 };
const power = (p, o) => {
  const has = t => o.objects.filter(q => q.t === t), run = p.site.run;
  if (isRoom(o)) {
    const c = o.kind === 'kitchen' ? [{ n: 'Counter outlets 1', a: 20, w: 12, pr: 'GFCI and AFCI' }, { n: 'Counter outlets 2', a: 20, w: 12, pr: 'GFCI and AFCI' }, { n: 'Lighting', a: 15, w: 14, pr: 'AFCI' }] : [{ n: 'Bathroom outlets', a: 20, w: 12, pr: 'GFCI' }, { n: 'Light and fan', a: 15, w: 14, pr: 'Check local rule' }];
    for (const q of o.objects) { const t = OBJECTS[q.t]; if (t.circuit) c.push({ n: t.circuit, a: t.amp, w: t.amp === 50 ? 6 : 12, pr: t.amp === 50 ? 'GFCI, check adopted code' : 'GFCI and AFCI, check adopted code' }); }
    return { room: true, circuits: c, outlets: o.kind === 'kitchen' ? Math.ceil(2 * (o.W + o.D) / 6) : 2, fan: o.kind === 'bath' ? Math.max(50, Math.ceil(o.W * o.D / 10) * 10) : 0 };
  }
  const loads = []; for (const q of o.objects) { const t = OBJECTS[q.t]; if (t.elec) loads.push({ n: 'Outlets at the bar', w: t.elec }); if (t.watt) loads.push({ n: t.n, w: t.watt }); }
  const tr = trim(o), fr = isPav(o) ? sum(sides(o)) + o.W : 0; if (tr.led && fr) loads.push({ n: 'LED strips', w: Math.round(fr * 3) }); if (tr.sconce && fr) loads.push({ n: 'Post lights', w: 20 });
  if (o.strings) loads.push({ n: o.strings + ' light strings', w: o.strings * 50 });
  if (!loads.length) return null; const W = sum(loads, l => l.w), amps = W / 120, single = amps <= 16;
  const vd = g => 2 * run * Math.min(amps, 16) * OHM[g] / 1000 / 120 * 100, wire = [12, 10, 8].find(g => vd(g) <= 3) || 8;
  return { loads, W, amps, single, wire, vd: vd(wire), vd12: vd(12), run, outlets: Math.max(1, has('bar').length * 2 + has('cooler').length), circuits: single ? [{ n: 'Outlets and lights', a: 20, w: wire, pr: 'GFCI' }] : [{ n: 'Feeder to a small outdoor panel', a: 0, w: 0, pr: 'Sized by electrician' }] };
};

/* ---------- Materials ---------- */
const takeoff = (p, o) => {
  const L = [], add = (trade, key, q, why) => { if (q > 0) L.push({ trade, key, q, why }); }, f = frame(o), g = grade(p, o), w = water(p, o), e = power(p, o), dk = deckFrame(o);
  const stick = (k, L1) => L1 > 16 ? k + 'x20' : k;
  if (f) {
    for (const [stock, key] of [[8, 'post8'], [12, 'post12'], [16, 'post16']]) add('frame', key, f.posts.filter(x => x.cut <= stock && x.cut > (stock === 8 ? 0 : stock - 4)).length, 'Posts, cut to length');
    add('frame', 'post8', f.braces / 2, f.braces + ' knee braces, two from each post');
    const bm = {}; for (const b of f.beams) { const key = !b.ok || !b.stock ? 'engbeam' : b.stock === 16 ? b.k : b.k + 'x20', n = (b.count || 1) * (key === 'engbeam' ? 1 : b.ply); bm[key] = bm[key] || { q: 0, w: [] }; bm[key].q += n; bm[key].w.push(b.n.toLowerCase()); }
    for (const [key, v] of Object.entries(bm)) add('frame', key, v.q, 'For the ' + v.w.join(' and '));
    const long = Math.max(...f.rafters.map(r => r.len)), rk = stick(f.rafter.k, long); add('frame', rk, pack(f.rafters.map(r => r.len), long > 16 ? 20 : 16), f.rafters.length + ' rafters at ' + Math.round(o.oc * 12) + ' in');
    const pur = []; const R = roofPoly(o), y0 = Math.min(...R.map(a => a[1])), y1 = Math.max(...R.map(a => a[1])); if (o.roof !== 'open') for (let y = y1; y > y0 + 0.5; y -= 2) pur.push(o.kind === 'tri' ? (R[1][0] - R[2][0]) * (y - y0) / (y1 - y0) : o.W + 2 * o.so);
    add('frame', '2x4', pack(pur, 16), 'Purlins at 24 in to carry the roof panels');
    add('frame', 'concrete', sum(f.posts, x => x.bags), f.posts.length + ' footings, ' + [...new Set(f.posts.map(x => x.dia + ' in'))].join(' and ') + ' wide, 3 ft deep');
    add('frame', 'gravel', f.posts.length, 'Under each footing'); add('frame', 'postbase', f.posts.length, 'One per post'); add('frame', 'postcap', f.posts.length, 'One per post'); add('frame', 'tie', f.rafters.length * 2, 'Both ends of each rafter'); add('frame', 'screws', 1, 'Frame fasteners');
    if (o.roof !== 'open') { const cov = { metal: 3, galv: 1.79, poly: 2 }[o.roof], pcs = [], xs = R.map(a => a[0]), ax = R[0][0], lo = Math.min(...xs), hi = Math.max(...xs);
      for (let x = lo; x < hi - 0.05; x += cov) { const e = x < ax && x + cov > ax ? 0 : x >= ax ? (x - ax) / (hi - ax) : (ax - x - cov) / (ax - lo); pcs.push((o.kind === 'tri' ? (y1 - y0) * (1 - Math.max(0, e)) : y1 - y0) * f.k); }
      add('frame', o.roof, pack(pcs, 12), 'Covers ' + Math.round(f.roof) + ' sq ft of sloped roof with offcuts reused'); add('frame', 'roofbits', 1, 'Roof fixing'); }
    if (o.gutter) add('drain', 'gutter', Math.ceil(Math.max(...R.map(a => a[0])) - Math.min(...R.map(a => a[0])) + o.Hf), 'Front edge plus one downspout');
  }
  if (g && g.bank) { const why = 'Drain along the uphill edge, ' + ftin(g.bank) + ' long'; add('drain', 'pipe', Math.ceil(g.bank + 5), why); add('drain', 'stone', Math.ceil(g.bank * 1.5 / 27 * 10) / 10, why); add('drain', 'wrap', Math.ceil(g.bank * 5), why); }
  const tr = trim(o); if (f) { const per = sum(sides(o)) + o.W; if (tr.stain !== 'natural') add('frame', 'stain', Math.ceil((f.posts.length * 20 + per * 4 + sum(f.rafters, r => r.len) * 1.6) / 250), TRIM.stain[tr.stain] + ' on the frame, one coat. Wait until treated wood is dry.'); if (tr.ceil && o.roof !== 'open') add('frame', 'ceil', Math.ceil(f.roof * 1.1), 'Under the roof panels, plus 10% waste'); if (tr.screens !== 'none') add('furnish', 'screen', o.kind === 'tri' ? 2 : 3, 'One for each closed side'); if (tr.curtain) add('furnish', 'curtain', 2, 'Front posts'); if (tr.led) add('furnish', 'led', Math.ceil(per), 'Along the beams'); if (tr.sconce) add('furnish', 'sconce', 2, 'Front posts'); }
  if (g && tr.edge === 'stone') add('patio', 'border', Math.ceil(g.edge), 'Around the patio'); if (g && tr.edge === 'gravel') add('patio', 'pebble', Math.ceil(g.edge * 1.5 * 0.33), '18 in wide and 4 in deep around the patio');
  if (g) { const A = g.area, t = (o.mix.step + o.mix.flag + o.mix.brick) || 1, mx = k => Math.ceil(A * o.mix[k] / t * 1.1);
    add('patio', 'base', Math.ceil(A / 3 * 1.15 / 0.5), '4 in compacted over ' + Math.round(A) + ' sq ft'); add('patio', 'sand', Math.ceil(A / 12 * 1.1 / 0.5), '1 in bedding'); add('patio', 'fabric', Math.ceil(A * 1.1), 'Between soil and base');
    add('patio', 'step', mx('step'), o.mix.step + '% of the patio, plus 10% waste'); add('patio', 'flag', mx('flag'), o.mix.flag + '% of the patio, plus 10% waste'); add('patio', 'brick', mx('brick'), o.mix.brick + '% of the patio, plus 10% waste');
    add('patio', 'joint', Math.ceil(A / 60), 'About one bag per 60 sq ft'); add('patio', 'edging', Math.ceil(g.edge), 'All the way around'); }
  if (dk) { add('deckt', 'post8', Math.ceil(dk.posts.length / Math.max(1, Math.floor(8 / Math.max(1, o.H)))), dk.posts.length + ' posts'); add('deckt', 'concrete', dk.posts.length * 5, dk.posts.length + ' footings, 16 in wide, 2 ft deep'); add('deckt', 'postbase', dk.posts.length, 'One per post');
    add('deckt', dk.beam.k, pack(Array(dk.rows * dk.beam.ply).fill(o.W), 16), dk.rows + ' beams'); add('deckt', dk.joist.k, pack(Array(dk.joists).fill(o.D), 16), dk.joists + ' joists at 16 in'); add('deckt', 'deck54', Math.ceil(dk.A / (5.625 / 12) / 12 * 1.1), Math.round(dk.A) + ' sq ft plus 10% waste'); add('deckt', 'tie', dk.joists * dk.rows, 'Joists to beams'); add('deckt', 'screws', 1, 'Deck fasteners'); if (o.H >= 2.5) add('deckt', 'rail', Math.ceil(o.W + 2 * o.D), 'Three sides. Required over 30 in.'); }
  if (e && !e.room) { add('elec', e.wire === 12 ? 'uf12' : 'uf10', Math.ceil((e.run + 20) / 100), e.run + ' ft from the panel plus slack'); add('elec', 'gfci', e.outlets, 'Outlets'); if (!e.single) add('elec', 'subpanel', 1, 'Load is more than one 20 A circuit'); add('furnish', 'lights', o.strings, 'Warm string lights'); }
  if (isRoom(o)) { const A = o.W * o.D, wa = 2 * (o.W + o.D) * o.Hr, tops = sum(o.objects.filter(q => OBJECTS[q.t].top), q => { const s = size(q); return s.w * (s.d + 0.125); });
    add('room', 'floor', Math.ceil(A * 1.1), Math.round(A) + ' sq ft plus 10% waste'); add('room', 'paint', Math.ceil(wa / 350 * 2), 'Two coats on ' + Math.round(wa) + ' sq ft of wall'); add('room', 'quartz', Math.ceil(tops), 'Counters, measured from the plan');
    const wet = o.objects.filter(q => OBJECTS[q.t].wet); if (wet.length) { add('room', 'walltile', Math.ceil(sum(wet, q => { const s = size(q); return (s.w + 2 * s.d) * 7; }) * 1.1), 'Three walls around the tub or shower, 7 ft high'); add('room', 'tilekit', 1, 'Wet wall setup'); }
    if (e.fan) add('room', 'fan', 1, 'At least ' + e.fan + ' CFM for this room'); add('elec', 'roomelec', 1, e.circuits.length + ' circuits'); add('room', 'roomplumb', 1, plumbing(o).length + ' fixtures'); }
  const cnt = {}; for (const q of o.objects) { const t = OBJECTS[q.t]; if (t.site || t.ref || (t.open && !isRoom(o))) continue; cnt[q.t] = (cnt[q.t] || 0) + 1; }
  for (const [t, n] of Object.entries(cnt)) { const d = OBJECTS[t]; L.push({ trade: isRoom(o) ? 'room' : 'furnish', key: d.price || 'obj.' + t, q: n, why: 'Placed on the plan' }); }
  const out = []; for (const l of L) { const s = out.find(z => z.key === l.key && z.trade === l.trade); if (s) { s.q += l.q; if (!s.why.includes(l.why)) s.why += '. ' + l.why; } else out.push(l); }
  return out.map(l => priced(p, l));
};
const info = key => key.startsWith('obj.') ? { n: OBJECTS[key.slice(4)].n, u: 'each', p: null, q: OBJECTS[key.slice(4)].n } : PRICES[key];
const priced = (p, l) => { const d = info(l.key), own = p.prices[l.key], pr = own || (d.p != null ? d : null); return { ...l, n: d.n, u: d.u, p: pr ? pr.p : null, lo: own ? own.p : d.lo, hi: own ? own.p : d.hi, mine: !!own, seen: pr ? pr.seen : null, src: own ? own.src || 'Your price' : d.src, url: own ? null : d.url, note: own ? '' : d.note || '', find: 'https://www.homedepot.com/s/' + encodeURIComponent(d.q || d.n.replace(/[×]/g, 'x')), total: pr ? pr.p * l.q : null }; };

/* ---------- Budget ---------- */
const hoursFor = (p, o) => { // Planning guesses for one careful adult with a helper.
  const f = frame(o), g = grade(p, o), e = power(p, o), dk = deckFrame(o), h = {};
  if (g) h.site = (g.cut + g.fill) * 3; if (f) h.frame = 8 + f.posts.length * 4 + f.roof * 0.35; if (dk) h.deckt = 12 + dk.posts.length * 2.5 + dk.A * 0.2; if (g) h.patio = g.area * 0.3; if (o.gutter && f) h.drain = 6; if (g && g.bank) h.drain = (h.drain || 0) + g.bank * 0.35; if (e) h.elec = e.room ? e.circuits.length * 5 : 8 + e.run * 0.12; if (isRoom(o)) h.room = 30 + o.W * o.D * 0.9 + o.objects.length * 3; return h;
};
const budget = (p, o) => {
  const lines = takeoff(p, o), h = hoursFor(p, o), f = frame(o), g = grade(p, o), e = power(p, o), dk = deckFrame(o), tax = 1 + p.tax / 100, rows = [];
  const mat = t => { const L = lines.filter(l => l.trade === t); return { m: sum(L, l => l.total || 0) * tax, lo: sum(L, l => l.p == null ? 0 : l.lo * l.q) * tax, hi: sum(L, l => l.p == null ? 0 : l.hi * l.q) * tax, miss: L.filter(l => l.p == null).length, n: L.length }; };
  const pro = { };
  if (g) { const t = (o.mix.step + o.mix.flag + o.mix.brick) || 1, mix = k => (PRO.patioConc[k] * o.mix.step + PRO.patioFlag[k] * o.mix.flag + PRO.patioBrick[k] * o.mix.brick) / t; pro.patio = [g.area * mix('lo'), g.area * mix('hi'), Math.round(g.area) + ' sq ft at $' + Math.round(mix('lo')) + ' to $' + Math.round(mix('hi')), ['patioConc', 'patioFlag', 'patioBrick']]; pro.site = [g.area * PRO.grade.lo, g.area * PRO.grade.hi, Math.round(g.area) + ' sq ft at $0.40 to $2', ['grade']]; }
  if (f) { const k = o.roof === 'open' ? 'pergola' : 'pavilion', r = PRO[k]; pro.frame = [f.plan * r.lo, f.plan * r.hi, Math.round(f.plan) + ' sq ft of ' + (o.roof === 'open' ? 'open frame' : 'roof') + ' at $' + r.lo + ' to $' + r.hi, [k]]; } if (dk) pro.deckt = [dk.A * PRO.deck.lo, dk.A * PRO.deck.hi, Math.round(dk.A) + ' sq ft at $50 to $64', ['deck']];
  if (isRoom(o)) { const r = PRO[o.kind], A = o.W * o.D; pro.room = [A * r.lo, A * r.hi, Math.round(A) + ' sq ft at $' + r.lo + ' to $' + r.hi + ', whole room', [o.kind]]; }
  const hr = (t, r) => { const m = mat(t); pro[t] = [h[t] * PRO[r].lo + m.lo, h[t] * PRO[r].hi + m.hi, Math.round(h[t]) + ' hours at $' + PRO[r].lo + ' to $' + PRO[r].hi + ', plus materials', [r]]; };
  if (e) hr('elec', 'electrician'); if (h.drain) hr('drain', 'general');
  for (const t of Object.keys(TRADES)) { const m = mat(t); if (!m.n && !pro[t] && t !== 'permit') continue; const P = pro[t] || null;
    if (t === 'permit') { const v = p.prices.permit; rows.push({ t, n: TRADES[t], diy: v ? v.p : 0, diyLo: v ? v.p : 0, diyHi: v ? v.p : 0, pro: v ? v.p : 0, proLo: v ? v.p : 0, proHi: v ? v.p : 0, hours: 0, miss: v ? 0 : 1, fixed: true, how: v ? 'Your figure' : 'Ask the Office of Buildings' }); continue; }
    const r = { t, n: TRADES[t], diy: m.m, diyLo: m.lo, diyHi: m.hi, hours: h[t] || 0, miss: m.miss, extra: lines.filter(l => l.trade === t && l.p == null && ['stain', 'ceil', 'border', 'pebble'].includes(l.key)).length, fixed: !P }; if (P) Object.assign(r, { proLo: P[0], proHi: P[1], pro: (P[0] + P[1]) / 2, how: P[2], refs: P[3] }); else Object.assign(r, { proLo: m.lo, proHi: m.hi, pro: m.m, how: 'Same either way' }); rows.push(r); }
  // A whole-room contractor price already includes the electrician.
  const who = t => p.hire[t] || 'diy', c = 1 + p.cont / 100, roomPro = isRoom(o);
  const tot = f2 => { const a = { m: 0, lo: 0, hi: 0, hours: 0, miss: 0 }, allPro = roomPro && f2('room') === 'pro'; for (const r of rows) { const P = f2(r.t) === 'pro' && !r.fixed; if (allPro && r.t === 'elec') continue; a.m += P ? r.pro : r.diy; a.lo += P ? r.proLo : r.diyLo; a.hi += P ? r.proHi : r.diyHi; a.hours += P ? 0 : r.hours; a.miss += P && !['elec', 'drain'].includes(r.t) ? r.extra || 0 : r.miss; } return { ...a, m: a.m * c, lo: a.lo * c, hi: a.hi * c }; };
  return { lines, rows, diy: tot(() => 'diy'), pro: tot(() => 'pro'), mix: tot(who), who, missing: lines.filter(l => l.p == null) };
};

/* ---------- Steps and timeline ---------- */
const plan = (p, o) => {
  const f = frame(o), g = grade(p, o), e = power(p, o), w = water(p, o), dk = deckFrame(o), h = hoursFor(p, o), T = [], room = isRoom(o);
  const t = (id, n, trade, hrs, pro, deps, steps, x = {}) => T.push({ id, n, trade, hrs, pro, deps, steps, ...x });
  t('measure', room ? 'Measure the room' : 'Measure the yard', null, 4, 1, [], room ? ['Measure every wall, opening and ceiling height. Enter them in the app.', 'Find the shutoffs, the electrical panel and any vent or drain in the walls.', 'Photograph each wall.'] : ['Measure the corner and the distance to both property lines and the house.', 'Stretch a level string and record the ground height at the rear and both front corners.', 'Mark every tree within 15 ft with its trunk size.', 'Photograph the corner with four stakes set at a known size, so the design can be placed on the photo.']);
  t('permit', 'Permits' + (f ? ' and structural review' : ''), 'permit', 6, 2, ['measure'], room ? ['Ask the Office of Buildings which permits this room needs. Electrical and plumbing changes usually need one.', 'If you plan to do the work yourself, ask what an owner may do.'] : ['Ask the Office of Buildings whether this needs a building permit at its size.', 'Ask Zoning about setbacks, height and lot coverage.', 'Ask the City Arborist about trees and root zones near the footings.', ...(f ? ['Have a structural engineer review the frame, bracing, uplift and footings.'] : [])], { wait: p.permitDays, waitN: 'Waiting for approval' });
  if (!room) t('locate', 'Call 811', null, 0.5, 1, ['permit'], ['Call 811 or file online so utility lines are marked before you dig.', 'Private lines, such as irrigation or a shed feed, are not marked by 811.'], { wait: 4, waitN: 'Waiting for lines to be marked' });
  if (f) {
    const post = f.posts.map(x => x.id + ' ' + x.dia + ' in wide').join(', ');
    t('layout', 'Lay out the posts', 'frame', 4, 1, ['locate'], o.kind === 'tri' ? ['Stake the rear corner.', 'Mark the center line and measure ' + ftin(o.D) + ' to the front beam line.', 'Measure ' + ftin(-ends(o)[0]) + ' left and ' + ftin(ends(o)[1]) + ' right from that line, square to it.', 'Check the sides: left ' + ftin(sides(o)[0]) + ', right ' + ftin(sides(o)[1]) + ', front ' + ftin(o.W) + '.'] : ['Stake the four posts at ' + ftin(o.W) + ' by ' + ftin(o.D) + '.', 'Check that both diagonals are ' + ftin(Math.hypot(o.W, o.D)) + '.']);
    t('footings', 'Dig and pour footings', 'frame', f.posts.length * 4, 2, ['layout'], ['Dig 3 ft deep: ' + post + '.', 'Stop if you meet large roots and call the arborist.', 'Get the footing inspection before you pour, if a permit applies.', 'Mix and pour ' + sum(f.posts, x => x.bags) + ' bags. Set the post anchors and check them against the string lines.'], { wait: 7, waitN: 'Concrete curing' });
    t('frameup', 'Raise the frame', 'frame', 8 + f.roof * 0.2, 3, ['footings'], ['Cut posts so beam tops land at ' + f.posts.map(x => x.id.toLowerCase() + ' ' + ftin(x.h)).join(', ') + '.', 'Brace every post both ways before you lift anything. Use at least three people.', ...f.beams.map(b => 'Set the ' + b.n.toLowerCase() + ': ' + (b.ok && b.stock ? '(' + b.ply + ') ' + b.k + '.' : 'engineered beam, sized by your engineer.')), 'Add a knee brace in each direction at every post. Three posts cannot resist sideways push without them.', 'Hang ' + f.rafters.length + ' rafters (' + f.rafter.k + ') with a hurricane tie at each end.']);
    if (o.roof !== 'open') t('roof', 'Put on the roof', 'frame', f.roof * 0.15, 1, ['frameup'], ['Fix purlins flat at 24 in.', 'Lap panels so the upper sheet covers the lower one.', f.pitch < 3 ? 'The slope is ' + r1(f.pitch) + ' in 12, so seal every lap to the panel maker\'s instructions.' : 'The slope is ' + r1(f.pitch) + ' in 12. Follow the panel maker\'s screw pattern.', 'Work from a platform, not from the panels.']);
    if (o.gutter) t('gutter', 'Hang the gutter', 'drain', 6, 1, [o.roof === 'open' ? 'frameup' : 'roof'], ['Slope it toward the downspout post.', 'Send the water to a gravel pit of about ' + Math.ceil(w.trench) + ' cu ft, away from the footings and the neighbors.']);
  }
  if (dk) t('deck', 'Build the deck', 'deckt', h.deckt, 4, ['locate'], ['Set ' + dk.posts.length + ' footings 2 ft deep.', 'Set beams, then ' + dk.joists + ' ' + dk.joist.k + ' joists at 16 in.', 'Lay the boards with a gap for drainage.', o.H >= 2.5 ? 'Add a railing. It is required above 30 in.' : 'No railing is required below 30 in, but steps are.']);
  if (e && !room) t('trench', 'Trench and run power', 'elec', h.elec, 2, [f ? 'footings' : 'locate'], ['Keep the trench open for inspection.', 'Bury direct-burial cable 24 in deep. Other depths need conduit or a GFCI-protected 20 A circuit. Confirm with the inspector.', e.single ? 'Run one 20 A circuit in ' + e.wire + ' gauge. At ' + e.run + ' ft the voltage drop is ' + r1(e.vd) + '%.' : 'The load is ' + r1(e.amps) + ' A, so run one feeder to a small outdoor panel, not two separate circuits.', 'Use weather-resistant GFCI outlets with in-use covers.']);
  if (g) {
    t('dig', 'Dig out the patio', 'site', h.site, 1, [o.roof && o.roof !== 'open' && f ? 'roof' : f ? 'frameup' : 'locate', ...(e ? ['trench'] : [])], [o.free ? 'Mark the patio edge with the points listed under Site.' : 'Mark the edge with the curve offsets on the plan.', 'Dig about ' + r1(g.cut) + ' cubic yards' + (g.fill > 0.1 ? ' and fill ' + r1(g.fill) : '') + ', to 7 in below the finished height. The Site page shows how much at each spot.', ...(g.deep > 3 ? ['Fill low spots in 3 in layers and compact each one.'] : []), ...(g.bank ? ['Lay the uphill drain first: a trench 12 in wide and 18 in deep, lined with fabric, with pipe in stone. Slope the pipe at least 1% to a lower spot.'] : []), 'Hand dig around roots. Do not cut large ones.']);
    t('base', 'Lay and compact the base', 'patio', g.area * 0.12, 1, ['dig'], ['Lay fabric, then the base in two 2 in layers. Compact each one.', 'Slope it ' + p.site.fall + '% to the ' + g.dir + '. That is ' + r1(p.site.fall * 0.12 * 10) + ' in over 10 ft.', 'Screed 1 in of sand.']);
    t('pave', 'Lay the patio', 'patio', g.area * 0.18, 2, ['base'], ['Dry-lay the mix first. Stones differ in thickness, so adjust the sand under each.', 'Keep the walking surface even where people carry food and drinks.', 'Set the edging, sweep in joint sand and compact.']);
  }
  if (room) {
    t('order', 'Order cabinets and fixtures', 'room', 6, 1, ['permit'], ['Confirm sizes against your measurements before you order.'], { wait: 28, waitN: 'Waiting for delivery' });
    t('demo', 'Demolition', 'room', 14, 2, ['order'], ['Shut off water and power first.', 'In a house built before 1978, test for lead paint. Test old flooring and ceilings for asbestos.']);
    t('rough', 'Rough plumbing', 'room', 16, 2, ['demo'], [plumbing(o).map(x => x.n).join(', ') + '.', 'Leave walls open for inspection.']);
    t('wire', 'Rough electrical', 'elec', h.elec, 2, ['rough'], e.circuits.map(c => c.n + ': ' + c.a + ' A'), { wait: 3, waitN: 'Waiting for inspection' });
    t('walls', 'Close and finish walls', 'room', 18, 3, ['wire'], [o.kind === 'bath' ? 'Waterproof the wet walls before tile.' : 'Patch, sand and prime.', 'Paint two coats.']); t('floorT', 'Lay the floor', 'room', o.W * o.D * 0.12, 1, ['walls'], ['Check it is flat before you start.']);
    t('set', o.kind === 'bath' ? 'Set fixtures and vanity' : 'Set cabinets and counters', 'room', 18, 3, ['floorT'], o.kind === 'bath' ? ['Set the vanity, toilet and trim.', 'Run the water and check every joint.'] : ['Level the base cabinets.', 'Have counters measured after the cabinets are fixed.', 'Connect the sink and appliances.']);
  }
  t('finish', room ? 'Final checks' : 'Lights, plants and furniture', 'furnish', 8, 1, [room ? 'set' : g ? 'pave' : dk ? 'deck' : 'frameup', ...(o.gutter && f ? ['gutter'] : [])], room ? ['Test every outlet and drain.', 'Pass the final inspection.'] : ['Hang lights on hooks fixed to the beams, not the roof panels.', 'Keep hanging plants clear of heads and lights.', 'Pass the final inspection if a permit applies.']);
  // Your own tasks happen one at a time. Hired work and waiting can overlap them.
  let mine = 0; const end = {}; for (const k of T) { const pro = k.trade && k.trade !== 'furnish' && (p.hire[k.trade] || 'diy') === 'pro' || (room && p.hire.room === 'pro' && k.trade === 'elec'); k.who = pro ? 'pro' : 'diy'; k.days = pro ? k.pro : Math.max(1, Math.ceil(k.hrs / p.hours * 7)); k.start = Math.max(0, ...k.deps.map(d => end[d] || 0), pro ? 0 : mine); k.end = k.start + k.days; if (!pro) mine = k.end; end[k.id] = k.end + (k.wait || 0); k.from = addDays(p.start, k.start); k.to = addDays(p.start, k.end); k.done = !!p.done[k.id]; }
  const total = Math.max(...Object.values(end)); return { tasks: T, total, finish: addDays(p.start, total) };
};

/* ---------- What could go wrong ---------- */
const issues = (p, o, today = iso(new Date())) => {
  const I = [], f = frame(o), g = grade(p, o), w = water(p, o), e = power(p, o), dk = deckFrame(o), add = (lv, n, d, go) => I.push({ lv, n, d, go }), P = floorPoly(o), R = roofPoly(o), room = isRoom(o);
  if (p.space && p.space.src === 'photo' && !room) add('check', 'The space comes from a photo', 'Tracing is only as good as the markers in the photo. Check the main sizes with a tape before you buy or dig.', 'design');
  const SP = !room && spaceIn(p, o); if (SP && sticksOut(SP, P)) add('stop', 'Design goes outside the space', 'Use Fill the space, or make it smaller.', 'design');
  if (p.sizesAssumed && !room) add('stop', 'Sizes are starting guesses', 'The width and depth have not been measured on site yet. Measure the corner, then set them.', 'design');
  if (f) {
    for (const b of f.beams) if (!b.ok || !b.stock) add('stop', b.n + (b.count ? ' need' : ' needs') + ' an engineer', b.ok ? 'It is ' + ftin(b.len) + ' long and needs a longer beam than the 16 or 20 ft boards priced here.' : 'At a clear span of ' + ftin(b.span) + ', three 2×12s reach ' + Math.round(b.use * 100) + '% of their limit. Use an engineered beam or a smaller span.', 'site');
    for (const b of f.beams) if (b.ok && b.stock === 20) add('check', b.n + (b.count ? ' need' : ' needs') + ' 20 ft boards', 'It is ' + ftin(b.len) + ' long. Most stores stock 16 ft, and a joint in the middle of a clear span is not safe.', 'site');
    if (!f.rafter.ok) add('stop', 'Rafters are overloaded', 'A single 2×12 reaches ' + Math.round(f.rafter.use * 100) + '% of its limit at ' + ftin(f.rafter.span) + '. Reduce the depth or the spacing.', 'site');
    if (o.kind === 'tri') add('stop', 'Three posts need real bracing', 'A three-post frame has little to stop it twisting or leaning. Knee braces are included here, but an engineer should confirm the bracing, wind uplift and footings before you build.', 'site');
    if (o.Hr <= o.Hf) add('stop', 'The roof does not drain', 'The rear must be higher than the front.', 'design'); else if (f.pitch < 1 && o.roof !== 'open') add('stop', 'Roof is too flat', 'It slopes ' + r1(f.pitch) + ' in 12. These panels need more.', 'design'); else if (f.pitch < 3 && o.roof !== 'open') add('check', 'Low roof slope', 'At ' + r1(f.pitch) + ' in 12, lapped panels need sealant at every joint. At 3 in 12 or more they usually do not.', 'design');
    if (o.Hf < 7.5) add('check', 'Low front edge', 'The beam leaves ' + ftin(o.Hf - LUM[f.beams[0].k].d / 12) + ' of headroom.', 'design');
    if (w.onPatio && !o.gutter && o.roof !== 'open') add('stop', 'Rain lands on the patio', 'The roof edge is ' + ftin(w.edge - w.drip) + ' behind the front of the patio. Add a gutter.', 'design');
  }
  if (!room) {
    if (!p.site.measured && !(p.site.spots || []).length && g) add('check', 'Ground heights not measured', 'Grading assumes level ground. Use a level string and your photo, or type three heights.', 'site');
    if (g) { if (p.site.house === 'none') add('check', 'Say where the house is', 'The app can then keep patio water away from it.', 'site'); else if (g.dir === p.site.house) add('stop', 'Water runs toward the house', 'Choose another way for the patio to slope.', 'site'); if (!g.bank && g.uphill > 2) add('check', 'Water may run in from behind', 'The ground drops ' + r1(g.uphill) + '% from the rear toward the patio. Turn on the uphill drain.', 'site'); if (g.deep > 6) add('check', 'Deep fill', 'One spot needs ' + Math.round(g.deep) + ' in of fill. Compact it in layers, or lower the patio.', 'site'); if (g.natural > 8) add('check', 'Steep ground', 'It slopes ' + r1(g.natural) + '%. A low wall or step may be easier than one flat patio.', 'site'); }
    if (e && !p.site.runMeasured) add('check', 'Distance to the panel is a guess', 'It is set to ' + p.site.run + ' ft. This decides the wire size and cost.', 'site');
    if (f) add('check', 'Permit rules conflict', 'Some guides say Atlanta exempts detached structures up to 200 sq ft. Others say it requires a permit at any size. Yours has ' + Math.round(f.plan) + ' sq ft of roof. Ask the Office of Buildings before you order.', 'build');
    add('check', 'Trees and roots', 'In a wooded corner, footings and digging can harm protected trees. Ask the City Arborist first.', 'build');
  }
  if (e && !e.room) { if (!e.single) add('check', 'Too much load for one circuit', 'The planned load is ' + r1(e.amps) + ' A. A separate structure gets one supply, so this means a feeder and a small panel.', 'site'); else if (e.wire !== 12) add('info', 'Heavier wire needed', 'At ' + e.run + ' ft, 12 gauge would lose ' + r1(e.vd12) + '% of the voltage. The plan uses ' + e.wire + ' gauge.', 'site'); }
  const solid = o.objects.filter(q => !OBJECTS[q.t].ref && !['rug', 'chair', 'stool', 'pouf', 'lantern', 'path', 'door', 'window', 'wall30'].includes(q.t) && !OBJECTS[q.t].hung);
  for (const q of o.objects) { const t = OBJECTS[q.t]; if (t.fire && R && o.roof !== 'open' && inside(R, q.x, q.y)) add('stop', t.n + ' is under the roof', 'Open flame needs clearance from a wood frame. Move it out from under the roof, or follow the maker\'s clearances.', 'design'); if (!t.site && !t.hung && !t.open && !t.yard && P && !['planter', 'shrub'].includes(q.t) && !inside(P, q.x, q.y)) add('check', t.n + ' is off the ' + (room ? 'floor' : 'patio'), 'Move it or make the space larger.', 'design'); if (q.t === 'firepit' || q.t === 'grill') add('check', t.n + ' needs clear space', 'Keep it at least 10 ft from fences, the house and low branches, and check local burning rules.', 'design'); if (q.t === 'barsink') add('check', 'Bar sink needs a real drain', 'It adds a water line and a drain to the sewer. The budget does not include either.', 'site'); }
  for (let i = 0; i < solid.length; i++) for (let j = 0; j < i; j++) if (overlap(solid[i], solid[j])) add('check', OBJECTS[solid[i].t].n + ' overlaps the ' + OBJECTS[solid[j].t].n.toLowerCase(), 'Drag one of them clear.', 'design');
  if (f) for (const q of solid) if (f.posts.some(s => inside(corners(q), s.x, s.y))) add('check', OBJECTS[q.t].n + ' hits a post', 'Drag it clear.', 'design');
  if (o.kind === 'kitchen') { const g1 = t => o.objects.find(q => q.t === t), a = g1('sink36'), b = g1('range'), c = g1('fridge'); if (a && b && c) { const d = (m, n) => Math.hypot(m.x - n.x, m.y - n.y), T = d(a, b) + d(b, c) + d(c, a); add(T > 26 || T < 12 ? 'check' : 'info', 'Work triangle is ' + ftin(T), 'The usual target is 12 to 26 ft between sink, range and fridge.', 'design'); } else add('check', 'Missing a main appliance', 'Place a sink, range and refrigerator.', 'design'); }
  for (const q of o.objects) if (q.t === 'toilet') { const s = o.objects.filter(z => z !== q && !OBJECTS[z.t].open).map(z => Math.min(...corners(z).map(c => Math.abs(c[0] - q.x)))).concat(o.W / 2 - Math.abs(q.x)), m = Math.min(...s); if (q.rot % 180 === 0 && m < 1.24) add('check', 'Toilet is tight', 'There is ' + ftin(m) + ' beside its center line. Code usually asks for 15 in.', 'design'); }
  if (dk && o.H > 2.5) add('check', 'Deck needs a railing', 'It is more than 30 in high.', 'design'); if (dk && (!dk.joist.ok || !dk.beam.ok)) add('stop', 'Deck frame is overloaded', 'Reduce the size or add a beam.', 'design');
  const L = takeoff(p, o), miss = L.filter(l => l.p == null), old = L.filter(l => l.p != null && daysBetween(l.seen, today) > 60);
  if (miss.length) add('check', miss.length + (miss.length === 1 ? ' item has' : ' items have') + ' no price', 'Anything without a price is left out of the totals, so the real cost is higher.', 'budget'); if (old.length) add('check', old.length + (old.length === 1 ? ' price is' : ' prices are') + ' over 60 days old', 'Recheck them before you commit.', 'budget');
  const rank = { stop: 0, check: 1, info: 2 }; return I.sort((a, b) => rank[a.lv] - rank[b.lv]);
};
const summary = (p, o) => { const f = frame(o), g = grade(p, o), b = budget(p, o), t = plan(p, o), is = issues(p, o), dk = deckFrame(o); return { b, t, is, covered: f ? f.plan : 0, floor: g ? g.area : o.W * o.D, hours: b.mix.hours, stops: is.filter(i => i.lv === 'stop').length, dk }; };

/* ---------- Suggested designs ---------- */
// Furniture groups: each part is [type, right, forward, turn, own size].
const SETS = {
  dining: { n: 'dining for four', parts: [['round', 0, 0, 0], ['chair', 0, -2.2, 180], ['chair', 2.2, 0, 270], ['chair', 0, 2.2, 0], ['chair', -2.2, 0, 90]] },
  small: { n: 'a table for two', parts: [['round', 0, 0, 0, { w: 2.5, d: 2.5 }], ['chair', -1.8, 0, 90], ['chair', 1.8, 0, 270]] },
  bar: { n: 'a bar with stools', wall: true, parts: [['bar', 0, 0, 0], ['stool', -1.7, 2, 0], ['stool', 0.2, 2, 0], ['cooler', 4.1, 0, 0]] },
  lounge: { n: 'a sofa group', parts: [['rug', 0, 0, 0, { w: 6.5, d: 5 }], ['sofa', 0, -3.3, 180], ['coffee', 0, -0.3, 0], ['lounge', -2, 2.9, 0], ['lounge', 2, 2.9, 0]] },
  nook: { n: 'two lounge chairs', parts: [['lounge', -2.2, 0, 0], ['coffee', 0, 0, 0, { w: 1.5, d: 1.5 }], ['lounge', 2.2, 0, 0]] },
  bench: { n: 'a bench', wall: true, parts: [['bench', 0, 0, 0]] },
  slatbar: { n: 'a wall bar', wall: true, parts: [['wallbar', 0, 0, 0, { w: 6 }], ['stool', -1.9, 1.75, 0], ['stool', 0, 1.75, 0], ['stool', 1.9, 1.75, 0]] },
  rockbar: { n: 'a wall bar', wall: true, parts: [['stonebar', 0, 0, 0, { w: 6 }], ['stool', -1.9, 1.75, 0], ['stool', 0, 1.75, 0], ['stool', 1.9, 1.75, 0]] },
  lshape: { n: 'an L-shaped sofa', rear: true, wall: true, parts: [['rug', 0.9, 0.9, 0, { w: 5.6, d: 5.6 }], ['sectional', 0, 0, 0], ['ledfire', 1.1, 1.1, 0]] },
  built: { n: 'a built-in bench', wall: true, parts: [['daybed', 0, 0, 0], ['ledfire', -0.6, 3.4, 0, { w: 2.6, d: 2.6 }], ['pouf', 2, 3.2, 0]] },
  feast: { n: 'dining for six', parts: [['long', 0, 0, 0], ['chair', -2, -2.1, 180], ['chair', 0, -2.1, 180], ['chair', 2, -2.1, 180], ['chair', -2, 2.1, 0], ['chair', 0, 2.1, 0], ['chair', 2, 2.1, 0]] },
  wick: { n: 'a woven chair', parts: [['wicker', 0, 0, 0]] }
};
// Put each group where it fits: on the floor, clear of posts and of each other, under the roof first.
const arrange = (o, want) => {
  const F = floorPoly(o), R = o.roof === 'open' ? null : roofPoly(o), posts = (frame(o) || { posts: [] }).posts, xs = F.map(q => q[0]), ys = F.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), put = [], left = [];
  const fits = q => { const c = boxes(q).flatMap(corners); return c.every(([x, y]) => inside(F, x, y)) && !posts.some(s => overlap(q, { t: 'chair', x: s.x, y: s.y, rot: 0, w: 1, d: 1 })) && !put.some(z => overlap(q, z)); };
  for (const k of want) { const S = SETS[k]; let best = null; for (let y = y0 + 1; y < y1; y += 0.5) for (let x = x0 + 1; x < x1; x += 0.5) { if (!inside(F, x, y)) continue; for (let r = 0; r < 360; r += S.wall ? 15 : 45) { const Q = S.parts.map(([t, a, b, rot, m]) => { const [u, v] = turn(a, b, r); return { t, x: x + u, y: y + v, rot: ((rot + r) % 360 + 360) % 360, ...m }; }); if (!Q.every(fits)) continue; const face = turn(0, 1, r), ctr = [(x0 + x1) / 2, y0 + (y1 - y0) * 0.6]; let s = R ? sum(Q, q => inside(R, q.x, q.y) ? 1 : 0) / Q.length * 10 : 0; s += S.wall ? -edgeGap(F, Q[0].x, Q[0].y) * 1.6 + ((ctr[0] - x) * face[0] + (ctr[1] - y) * face[1]) * 0.35 : Math.min(2.5, ...Q.map(q => edgeGap(F, q.x, q.y))) - (k === 'lounge' || k === 'nook' ? -face[1] * 0.6 : 0); if (S.wall && !S.rear) { let near = null; F.forEach((a, i) => { const b = F[(i + 1) % F.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 3) return; const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l / l, 0, 1), d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y); if (!near || d < near.d) { let nx = -dy / l, ny = dx / l; if ((ctr[0] - x) * nx + (ctr[1] - y) * ny < 0) { nx = -nx; ny = -ny; } near = { d, nx, ny }; } }); if (near) s += (near.nx * face[0] + near.ny * face[1]) * 3; s += Math.min(0, face[1]) * 6; } if (S.rear) { const cy = turn(-1, -1, r)[1]; s = (R ? sum(Q, q => inside(R, q.x, q.y) ? 1 : 0) / Q.length * 10 : 0) - (y - y0) * 0.9 - cy * 2.2 - Math.abs(x - ends(o)[0] / 2 - ends(o)[1] / 2) * 0.25; } s -= Math.max(0, y - y1 + 3) * 0.8; for (const z of put) s += Math.min(6, Math.hypot(z.x - x, z.y - y)) * 0.12; if (!best || s > best.s + 1e-9) best = { s, Q }; } } if (best) put.push(...best.Q); else left.push(S.n); }
  const edge = F.map((a, i) => { const b = F[(i + 1) % F.length]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }).concat(F), mid = [(x0 + x1) / 2, (y0 + y1) / 2], spare = edge.map(([x, y]) => { const d = Math.hypot(mid[0] - x, mid[1] - y) || 1; return { t: 'planter', x: x + (mid[0] - x) / d * 1.25, y: y + (mid[1] - y) / d * 1.25, rot: 0 }; }).filter(q => q.y > y0 + (y1 - y0) * 0.35);
  for (const sgn of [-1, 1]) { const q = spare.filter(z => (z.x - mid[0]) * sgn > 1).sort((a, b) => Math.abs(b.x - mid[0]) - Math.abs(a.x - mid[0])).find(fits); if (q) put.push(q); }
  if (isPav(o)) for (const t of [0.25, 0.5, 0.75]) put.push({ t: 'hang', x: ends(o)[0] + o.W * t, y: o.D, rot: 0 });
  return { objects: put.map(q => ({ id: uid(), ...q, x: Math.round(q.x * 100) / 100, y: Math.round(q.y * 100) / 100 })), left };
};
const USES = { party: 'Bar and dining', lounge: 'Lounging', dine: 'Dining' };
const NEED = { party: ['bar', 'dining', 'nook'], lounge: ['lounge', 'small', 'bench'], dine: ['dining', 'bench', 'nook'] };
// Whole looks: finishes and furniture together. The size of the design is not touched.
const LOOKS = {
  lounge: { n: 'Dark lounge', roof: 'poly', trim: { stain: 'black', screens: 'half', led: true, sconce: true, pave: 'wild', edge: 'stone' }, mix: { step: 0, flag: 75, brick: 25 }, need: ['lshape', 'slatbar', 'wick'], extra: ['pendant', 'urn'] },
  stone: { n: 'Stone bar', roof: 'metal', trim: { stain: 'cedar', ceil: true, curtain: true, led: true, sconce: true, pave: 'wild', edge: 'stone' }, mix: { step: 0, flag: 100, brick: 0 }, need: ['lshape', 'rockbar', 'wick'], extra: ['pendant', 'fan', 'path'] },
  garden: { n: 'Garden dining', roof: 'poly', trim: { stain: 'walnut', screens: 'half', pave: 'wild', edge: 'gravel' }, mix: { step: 0, flag: 60, brick: 40 }, need: ['feast', 'built'], extra: ['pendant', 'hang', 'fan', 'path'], strings: 2 },
  all: { n: 'Bar, lounge and dining', roof: 'metal', trim: { stain: 'cedar', ceil: true, screens: 'closed', led: true, sconce: true, pave: 'wild', edge: 'stone' }, mix: { step: 30, flag: 70, brick: 0 }, need: ['rockbar', 'lshape', 'small'], extra: ['pendant', 'fan', 'path'] }
};
const dress = (o, key) => {
  const L = LOOKS[key], z = { ...clone(o), trim: trim({ trim: L.trim }) }; if (z.mix) z.mix = clone(L.mix); if (isPav(z)) { if (z.roof !== 'open') z.roof = L.roof; z.strings = L.strings || 0; }
  const a = arrange(z, L.need), put = a.objects.filter(q => !['planter', 'hang'].includes(q.t)), R = roofPoly(z), F = floorPoly(z), xm = (ends(z)[0] + ends(z)[1]) / 2, posts = (frame(z) || { posts: [] }).posts, has = t => put.find(q => t.includes(q.t)), add = (t, x, y) => put.push({ id: uid(), t, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, rot: 0 });
  const bar = has(['wallbar', 'stonebar']), din = has(['long', 'round']), clear = q => inside(F, q.x, q.y) && corners(q).every(c => inside(F, ...c)) && !put.some(k => !OBJECTS[k.t].hung && k.t !== 'rug' && overlap(k, q)) && !posts.some(s => Math.hypot(s.x - q.x, s.y - q.y) < 1.5);
  if (R && L.extra.includes('pendant') && (bar || din)) { const on = bar || din; for (const s of [-1.5, 1.5]) { const [u, v] = turn(s, bar ? 1.1 : 0, on.rot); if (inside(R, on.x + u, on.y + v)) add('pendant', on.x + u, on.y + v); } }
  if (R && L.extra.includes('fan')) add('cfan', xm, z.D * 0.66); if (R && L.extra.includes('hang')) for (const t of [0.14, 0.5, 0.86]) add('hang', ends(z)[0] + z.W * t, z.D);
  const spots = F.flatMap(c => { const my = z.D * 0.7, d = Math.hypot(c[0] - xm, c[1] - my) || 1; return [1.35, 1.9].map(k => [c[0] + (xm - c[0]) / d * k, c[1] + (my - c[1]) / d * k]); });
  for (const t of [L.extra.includes('urn') ? 'urn' : 'fern', 'fern', 'fern']) { const far = q => Math.min(6, ...put.filter(k => ['fern', 'urn'].includes(k.t)).map(k => Math.hypot(k.x - q.x, k.y - q.y))) + (t === 'urn' ? q.x * 0.2 : 0) - Math.max(0, q.y - z.D - 2) - (q.y > z.D ? 1 : 0), q = spots.map(([x, y]) => ({ t, x, y, rot: 0 })).filter(q => (q.y < z.D * 0.9 || Math.abs(q.x - xm) > z.W * 0.3) && clear(q)).sort((m, n) => far(n) - far(m))[0]; if (q) add(t, q.x, q.y); }
  if (L.extra.includes('path')) { const P = F.filter(c => c[1] > z.D * 0.9); for (const t of [0.08, 0.3, 0.7, 0.92]) { const c = P[Math.round((P.length - 1) * t)]; if (c) { const d = Math.hypot(c[0] - xm, c[1]) || 1; add('path', c[0] + (c[0] - xm) / d * 1.1, c[1] + c[1] / d * 1.1); } } }
  z.objects = put; return { o: z, left: a.left };
};
const seats = o => sum(o.objects, q => ({ sectional: 6, daybed: 3, wicker: 1, pouf: 1, chair: 1, stool: 1, bench: 2, sofa: 3, lounge: 1 }[q.t] || 0));
const CONCEPTS = [
  { k: 'tri', n: 'Three-post corner roof', lim: '16', why: 'The largest triangular roof that standard 16 ft boards can carry. Three posts keep the middle open.' },
  { k: 'tri', n: 'Wider corner roof', lim: '20', why: 'The same idea with 20 ft boards, which are harder to find and to lift.' },
  { k: 'rect', n: 'Four-post roof', lim: '16', why: 'Four posts are much steadier than three, and the square roof has simpler cuts and less waste.' },
  { k: 'rect', n: 'Open pergola', lim: '16', roof: 'open', why: 'Open rafters for vines and lights. No panels or gutter, but it will not keep rain off.' },
  { k: 'patio', n: 'Patio only', why: 'Paving shaped to your space with no roof. It skips the frame, the engineer and the deep post footings.' },
  { k: 'deck', n: 'Low deck', why: 'A floor on small footings. It suits uneven ground and needs far less digging near tree roots than paving.' }
];
// Every suggestion is sized to the space, built from lumber that can span it, and checked before it is shown.
const ideas = (p, cur, use = 'party', look = '') => {
  const q = { ...clone({ ...p, photos: [], options: [] }), options: [] }, traced = !!p.space; if (!traced) q.space = { src: 'tape', form: 'corner', P: floorPoly(cur).map(a => toSite(cur.at, ...a)) };
  return CONCEPTS.map(c => { const o = newOption(c.k, c.n); if (cur.mix && o.mix) o.mix = clone(cur.mix); if (isPav(o)) { o.so = 0.5; o.oh = 1; o.Hf = isPav(cur) ? cur.Hf : 8; o.Hr = o.Hf + o.D * 0.26; if (c.roof) { o.roof = c.roof; o.gutter = false; } else if (cur.roof && cur.roof !== 'open') o.roof = cur.roof; } if (c.k === 'deck') o.H = 1.2; o.fit = { on: true, gap: 0.25, lim: c.lim || '16', follow: true }; q.options = [o]; const r = fill(q, o); if (!r) return null; const dr = look ? dress(r.o, look) : null, z = dr ? dr.o : r.o, a = dr || arrange(z, NEED[use]); if (!traced) { z.fit.on = false; } if (!dr) z.objects = a.objects; z.name = c.n; q.options = [z]; const s = summary(q, z), bad = s.is.filter(i => i.lv === 'stop' && !/real bracing|starting guesses/.test(i.n)); if (bad.length) return null; if (c.k === 'tri' && isPav(cur) && cur.kind === 'tri' && Math.abs(cur.W - z.W) < 0.6 && Math.abs(cur.D - z.D) < 0.6) return null;
    return { o: z, n: c.n, why: c.why, left: a.left, seats: seats(z), covered: isPav(z) && z.roof !== 'open' ? s.covered : 0, shade: z.roof === 'open' ? s.covered : 0, floor: s.floor, hours: s.b.diy.hours, diy: s.b.diy, pro: s.b.pro, engineer: c.k === 'tri', tags: [] }; }).filter(Boolean).reduce((L, x) => { if (!L.some(y => y.o.kind === x.o.kind && y.o.roof === x.o.roof && Math.abs(y.o.W - x.o.W) < 0.6 && Math.abs(y.o.D - x.o.D) < 0.6)) L.push(x); return L; }, []).map((x, i, L) => { const top = (f, t, ok = () => true) => { const M = L.filter(ok); const m = Math.max(...M.map(f)); if (M.includes(x) && f(x) === m && M.filter(y => f(y) === m).length === 1) x.tags.push(t); }; top(y => y.covered, 'Most cover', y => y.covered > 0); top(y => -y.pro.m, 'Lowest cost to hire'); top(y => -y.hours, 'Least work'); top(y => y.seats, 'Most seats'); return x; });
};

/* ---------- Sharing ---------- */
// What a contractor sees: the design and the site, never your budget, prices or hours.
const forContractor = p => { const q = clone(p); q.prices = {}; q.budget = null; q.done = {}; q.hire = {}; return q; };
const forLink = (p, who) => { const q = who === 'contractor' ? forContractor(p) : clone(p); q.photos = []; for (const o of q.options) delete o.shot; return q; };
const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const pipe = async (u, s) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(s)).arrayBuffer());
const pack64 = async x => b64(await pipe(new TextEncoder().encode(JSON.stringify(x)), new CompressionStream('deflate-raw')));
const unpack64 = async s => JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), new DecompressionStream('deflate-raw'))));

/* ---------- Matching a photo ---------- */
// Maps four ground points (feet) to four picture points. Returns a 3×3 matrix.
const homography = (src, dst) => { const A = []; for (let i = 0; i < 4; i++) { const [x, y] = src[i], [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
  for (let c = 0; c < 8; c++) { let m = c; for (let r = c; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r; if (Math.abs(A[m][c]) < 1e-10) return null; [A[c], A[m]] = [A[m], A[c]]; for (let r = 0; r < 8; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j < 9; j++) A[r][j] -= k * A[c][j]; } }
  const h = A.map((r, i) => r[8] / r[i]); return [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]]; };
const invert3 = m => { const [[a, b, c], [d, e, f], [g, h, i]] = m, D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g); return [[e * i - f * h, c * h - b * i, b * f - c * e], [f * g - d * i, a * i - c * g, c * d - a * f], [d * h - e * g, b * g - a * h, a * e - b * d]].map(r => r.map(v => v / D)); };
const apply3 = (m, x, y) => { const w = m[2][0] * x + m[2][1] * y + m[2][2]; return [(m[0][0] * x + m[0][1] * y + m[0][2]) / w, (m[1][0] * x + m[1][1] * y + m[1][2]) / w]; };
// Where the camera stood. Ground coordinates use plan axes; returned axes are in camera space (x right, y down, z forward).
const pose = (cal, w, h) => {
  const a = (cal.rot || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), src = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const u = i * cal.w / 2, v = j * cal.d / 2; return [cal.x + u * c - v * s, cal.y + u * s + v * c]; });
  const H = homography(src, cal.pts.map(([u, v]) => [(u - 0.5) * w, (v - 0.5) * h])); if (!H) return null; const k = i => H.map(r => r[i]), h1 = k(0), h2 = k(1), h3 = k(2);
  const f1 = -(h1[0] * h2[0] + h1[1] * h2[1]) / (h1[2] * h2[2]), f2 = (h1[0] ** 2 + h1[1] ** 2 - h2[0] ** 2 - h2[1] ** 2) / (h2[2] ** 2 - h1[2] ** 2), L = Math.max(w, h), good = v => isFinite(v) && v > (0.35 * L) ** 2 && v < (4 * L) ** 2;
  // Each formula is weak in a different view, so use the one with the stronger signal.
  const s1 = Math.abs(h1[2] * h2[2]), s2 = Math.abs(h2[2] ** 2 - h1[2] ** 2), cand = (s1 > s2 ? [f1, f2] : [f2, f1]).filter(good), f = cal.f > 0 ? cal.f : cand.length ? Math.sqrt(cand[0]) : 0.75 * L;
  const inv = v => [v[0] / f, v[1] / f, v[2]], len = v => Math.hypot(...v), a1 = inv(h1), a2 = inv(h2), a3 = inv(h3); let lam = 2 / (len(a1) + len(a2)); if (a3[2] * lam < 0) lam = -lam;
  let x = a1.map(v => v * lam), y = a2.map(v => v * lam); const t = a3.map(v => v * lam), n = v => { const l = len(v); return v.map(q => q / l); }, dot = sum([0, 1, 2], i => x[i] * y[i]); const x0 = x; x = n(x.map((v, i) => v - dot / 2 * y[i])); y = y.map((v, i) => v - dot / 2 * x0[i]); const d2 = sum([0, 1, 2], i => x[i] * y[i]); y = n(y.map((v, i) => v - d2 * x[i]));
  const up = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]].map(v => -v), cam = [-sum([0, 1, 2], i => x[i] * t[i]), -sum([0, 1, 2], i => y[i] * t[i]), -sum([0, 1, 2], i => up[i] * t[i])];
  return { f, x, y, up, t, cam, H, guessed: !cand.length, ok: cam[2] > 0.5 && cam[2] < 60 };
};
/* ---------- Scale from things in the photo ---------- */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, mixv = (a, s, b, t) => a.map((x, i) => x * s + b[i] * t);
const lensF = (mm, w, h) => mm / 43.27 * Math.hypot(w, h), rayAt = ([u, v], f, w, h) => [(u - 0.5) * w / f, (v - 0.5) * h / f, 1];
// Three points a known distance apart: [1-2, 1-3, 2-3]. Returns every place they could be, in camera space.
const threePoints = (px, L, f, w, h) => { const U = px.map(q => unit(rayAt(q, f, w, h))), c = [dot(U[0], U[1]), dot(U[0], U[2]), dot(U[1], U[2])], out = [], g = [4, 9, 16, 26, 42, 70];
  for (const a of g) for (const b of g) for (const e of g) { const d = [a, b, e]; let good = false; for (let i = 0; i < 30; i++) { const F = [d[0] ** 2 + d[1] ** 2 - 2 * d[0] * d[1] * c[0] - L[0] ** 2, d[0] ** 2 + d[2] ** 2 - 2 * d[0] * d[2] * c[1] - L[1] ** 2, d[1] ** 2 + d[2] ** 2 - 2 * d[1] * d[2] * c[2] - L[2] ** 2], J = [[2 * d[0] - 2 * d[1] * c[0], 2 * d[1] - 2 * d[0] * c[0], 0], [2 * d[0] - 2 * d[2] * c[1], 0, 2 * d[2] - 2 * d[0] * c[1]], [0, 2 * d[1] - 2 * d[2] * c[2], 2 * d[2] - 2 * d[1] * c[2]]], D = dot(J[0], cross(J[1], J[2])); if (Math.abs(D) < 1e-9) break; const K = invert3(J), s = K.map(r => dot(r, F)); s.forEach((v, j) => { d[j] -= clamp(v, -8, 8); }); if (Math.hypot(...s) < 1e-7) { good = true; break; } }
    if (good && d.every(v => v > 0.5 && v < 400) && !out.some(q => Math.hypot(q[0] - d[0], q[1] - d[1], q[2] - d[2]) < 0.05)) out.push(d.slice()); } return out.map(d => U.map((u, i) => u.map(v => v * d[i]))); };
// A measured corner: points are the corner, the left end and the right end. The corner is the rear post of the plan.
const cornerPose = (px, l, r, c, f, w, h) => { const g = fromSides(l, r, c); if (!g) return null; const xl = g.skew - g.W / 2; let best = null; for (const [A, B, E] of threePoints(px, [l, r, c], f, w, h)) { const x = unit(mixv(E, 1, B, -1)), foot = mixv(B, 1, x, -xl), y = unit(mixv(foot, 1, A, -1)), up = cross(x, y).map(v => -v), cam = [-dot(x, A), -dot(y, A), -dot(up, A)], cost = Math.abs(up[0]) * 4 + (up[1] > 0 ? 50 : 0) + Math.max(0, 3 - cam[2], (cam[2] - 9) * 0.3) * 3; if (!best || cost < best.cost) best = { cost, x, y, up, t: A, cam, f, geo: g, pts: [A, B, E] }; } return best && best.cam[2] > 0.5 ? best : null; };
// Something upright of known height, and how high the phone was held.
const uprightPose = (px, tall, eye, f, w, h) => { const [B, T] = px.map(q => rayAt(q, f, w, h)), b = Math.atan(B[1]), t = Math.atan(T[1]), hgt = p => eye - eye / Math.tan(p + b) * Math.tan(p + t); let lo = null, prev = null; for (let p = Math.max(-0.9, 0.02 - b); p < 1.3; p += 0.005) { const v = hgt(p) - tall; if (prev != null && prev[1] * v <= 0 && Math.abs(v - prev[1]) < 20) { lo = [prev[0], p]; break; } prev = [p, v]; } if (!lo) return null; let [a, c] = lo; for (let i = 0; i < 50; i++) { const m = (a + c) / 2; if ((hgt(a) - tall) * (hgt(m) - tall) <= 0) c = m; else a = m; }
  const p = (a + c) / 2, x = [1, 0, 0], up = [0, -Math.cos(p), -Math.sin(p)], y = [0, Math.sin(p), -Math.cos(p)], s = eye / -dot(up, B), t0 = B.map(v => v * s); return { x, y, up, t: t0, cam: [-dot(x, t0), -dot(y, t0), eye], f }; };
// The same camera written as four ground markers, which is how every photo is stored.
const calFrom = (ps, w, h, cy, s, at = { x: 0, y: 0, rot: 0 }) => { const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const P = ps.t.map((v, k) => v + ps.x[k] * i * s / 2 + ps.y[k] * (cy + j * s / 2)); return P[2] > 0.3 ? [P[0] / P[2] * ps.f / w + 0.5, P[1] / P[2] * ps.f / h + 0.5] : null; }); if (pts.some(q => !q)) return null; const [x, y] = turn(0, cy, at.rot); return { pts, w: s, d: s, x: x + at.x, y: y + at.y, rot: at.rot, f: ps.f }; };
const rescale = (ph, lens) => { const r = ph.ref; if (!r) return ph.cal; const f = lensF(lens, ph.w, ph.h), ps = r.m === 'corner' ? cornerPose(r.pts, r.l, r.r, r.c, f, ph.w, ph.h) : uprightPose(r.pts, r.h, r.eye, f, ph.w, ph.h); if (!ps) return null; const far = r.m === 'corner' ? ps.cam[1] : Math.hypot(ps.cam[0], ps.cam[1]); for (const k of [0.45, 0.3, 0.15, 0]) { const c = calFrom(ps, ph.w, ph.h, far * k, Math.min(6, Math.max(2, far * 0.3)), r.m === 'up' ? { x: r.x, y: r.y, rot: r.rot } : undefined); if (c) return c; } return null; };
const spotAt = (ps, q, w, h, z = 0) => { const d = rayAt(q, ps.f, w, h), v = [dot(ps.x, d), dot(ps.y, d), dot(ps.up, d)], s = (z - ps.cam[2]) / v[2]; return s > 0 ? [ps.cam[0] + v[0] * s, ps.cam[1] + v[1] * s] : null; };
// Each pair is a spot on the ground and the point on a level string straight above it. Returns ground heights around zero.
const levelSpots = (ps, pairs, w, h) => { let z = pairs.map(() => 0), P = []; for (let n = 0; n < 12; n++) { P = pairs.map((q, i) => spotAt(ps, q.g, w, h, z[i])); if (P.some(a => !a)) return null; const H = pairs.map((q, i) => { const d = rayAt(q.s, ps.f, w, h), v = [dot(ps.x, d), dot(ps.y, d), dot(ps.up, d)], dx = P[i][0] - ps.cam[0], dy = P[i][1] - ps.cam[1]; return ps.cam[2] + v[2] * (dx * v[0] + dy * v[1]) / (v[0] ** 2 + v[1] ** 2) - z[i]; }), L = sum(H) / H.length; z = H.map(v => L - v); } return P.map(([x, y], i) => ({ x, y, z: z[i] })); };
// The lens, as full-frame millimeters, from the details a phone saves inside a JPEG.
const exif35 = buf => { try { const d = new DataView(buf); if (d.getUint16(0) !== 0xffd8) return null; let p = 2; while (p < d.byteLength - 4) { const m = d.getUint16(p), n = d.getUint16(p + 2); if (m === 0xffe1 && d.getUint32(p + 4) === 0x45786966) { const b = p + 10, le = d.getUint16(b) === 0x4949, u2 = o => d.getUint16(b + o, le), u4 = o => d.getUint32(b + o, le), find = (o, tag) => { for (let i = 0, c = u2(o); i < c; i++) if (u2(o + 2 + i * 12) === tag) return o + 2 + i * 12 + 8; return null; }, e = find(u4(4), 0x8769), v = e && find(u4(e), 0xa405), mm = v ? u2(v) : 0; return mm >= 5 && mm <= 400 ? mm : null; } if ((m & 0xff00) !== 0xff00 || m === 0xffda) return null; p += 2 + n; } } catch { } return null; };
return { TRIM, trim, flagstones, boxes, LOOKS, dress, SETS, arrange, ideas, USES, seats, ends, sides, fromSides, sidesSpace, sticksOut, ground, lensF, threePoints, cornerPose, uprightPose, calFrom, rescale, spotAt, levelSpots, exif35, KINDS, TRADES, PRICES, PRO, OBJECTS, LUM, LOADS: { LIVE, DEAD, UPLIFT, SOIL }, isRoom, isPav, clone, sum, uid, ftin, feet, iso, addDays, daysBetween, r1, clamp, obj, newOption, newProject, starter, clean, size, area, inside, toSite, toPlan, spaceIn, calIn, cornerSpace, boxSpace, within, inset, edgeGap, LIMITS, fill, refill, patioPoly, roofPoly, floorPoly, roofZ, slope, pack, corners, overlap, frame, deckFrame, grade, water, plumbing, power, takeoff, info, budget, hoursFor, plan, issues, summary, forContractor, forLink, pack64, unpack64, homography, invert3, apply3, pose };
});
