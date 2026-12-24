// Turns a photo of paper into fields to check. The reading happens on the device; photos are not uploaded or kept.
// The parsing half has no screen code, so the tests can run it.
(function (root) {
'use strict';
const low = s => String(s || '').toLowerCase(), words = s => low(s).replace(/[^a-z0-9/]+/g, ' ').trim().split(' ').filter(Boolean);
const pad = n => String(n).padStart(2, '0'), MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
function dates(t) {
  const out = [], add = (y, m, d) => { y = +y; if (y < 100) y += 2000; const x = new Date(y, m - 1, d); if (y > 1999 && y < 2100 && x.getMonth() === m - 1) out.push(y + '-' + pad(m) + '-' + pad(d)); };
  String(t).replace(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b|\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})\b|\b([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})\b/g, (_, a, b, c, d, e, f, g, h, i) => { if (a) add(a, +b, +c); else if (d) add(f, +d, +e); else { const m = MON.indexOf(low(g)); if (m >= 0) add(i, m + 1, +h); } return ''; }); return out;
}
// Readers often see "$1,234.56" as "$1.234.56" or "S12.50".
const MONEY = /(?:[$S§]\s?)?(\d{1,3}(?:[,. ]\d{3})+|\d+)[.,](\d{2,4})\b(?![/\d%])/g;
function amounts(t) { const o = []; String(t).replace(MONEY, (m, a, b) => { const v = Math.round(Number(a.replace(/[^\d]/g, '') + '.' + b) * 100); if (v > 0) o.push(v); return ''; }); return o; }
const lineOf = (L, re) => L.find(l => re.test(l)) || '';
function near(L, re, get) { for (let i = 0; i < L.length; i++) if (re.test(L[i])) { const a = get(L[i].slice(L[i].search(re))); if (a.length) return a; const b = L[i + 1] ? get(L[i + 1]) : []; if (b.length) return b; } return []; }
function bestName(list, text) { const t = ' ' + words(text).join(' ') + ' '; let best = null, n = 0; for (const r of list) { const w = words(r.name).filter(x => !['inc', 'llc', 'co', 'the', 'and', 'supply', 'company', 'plumbing', 'services'].includes(x)); if (!w.length) continue; const s = w.filter(x => t.includes(' ' + x + ' ')).length / w.length; if (s > n && s >= 0.6) { n = s; best = r; } } return best; }
// Finds the part a line is about: its number first, then size and words.
function matchItem(items, line) {
  const flat = low(line).replace(/[^a-z0-9]/g, ''); for (const i of items) for (const k of [i.vendorSku, i.sku]) { const f = low(k).replace(/[^a-z0-9]/g, ''); if (f.length >= 4 && flat.includes(f)) return i; }
  const norm = s => low(s).replace(/(\d)\s+(\d\/\d)/g, '$1-$2').replace(/\b(cu|cop)\b/g, 'copper').replace(/\bell?s?\b/g, 'elbow').replace(/\bcoup(l|lg)?\b/g, 'coupling').replace(/[”"“]|\bin(ch)?\b/g, '" '), size = s => (norm(s).match(/\d+-\d\/\d|\d\/\d|\d+(?=\s*")/g) || []), t = norm(line), tw = new Set(words(t)), ts = size(line); let best = null, n = 0;
  for (const i of items) { const z = size(i.name); if (z.length && !z.every(x => ts.includes(x))) continue; const w = words(norm(i.name)).filter(x => !/^[\d/]+$/.test(x) && x.length > 1); const s = w.filter(x => tw.has(x)).length / (w.length || 1); if (s > n && s >= 0.6) { n = s; best = i; } } return best;
}
function lines(text, items) {
  const out = []; for (const l of text.split('\n').map(x => x.trim()).filter(Boolean)) {
    if (/\b(sub ?total|total|tax|freight|balance|amount due|invoice|page|terms|phone|fax|ship to|bill to|payment|thank)\b/i.test(l)) continue; const a = amounts(l), item = matchItem(items, l); if (!a.length && !item) continue; if (words(l).filter(w => /[a-z]{2}/.test(w)).length < 1) continue;
    const q = /^(\d{1,4})\s+(?![/\d"])/.exec(l) || /\b(\d{1,4})\s*(?:ea|each|ft|pcs?|rolls?|bx|box)\b/i.exec(l); let qty = q ? +q[1] : '', price = a[0] || '';
    if (a.length > 1 && qty) price = a.slice(0, -1).sort((x, y) => Math.abs(x * qty - a[a.length - 1]) - Math.abs(y * qty - a[a.length - 1]))[0]; out.push({ text: l, qty, price, itemId: item ? item.id : '' });
  } return out;
}
function read(kind, text, db, C) {
  text = String(text || ''); const L = text.split('\n').map(x => x.trim()).filter(Boolean), al = t => C.alive(db[t]), o = {};
  const D = dates(text), phone = (/\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}/.exec(text) || [''])[0], email = (/[\w.+-]+@[\w-]+\.[\w.]+/.exec(text) || [''])[0], id = (re) => { const m = re.exec(text); return m ? m[1] : ''; };
  o.po = id(/\b(?:P\.? ?O\.?|purchase order|work order|W\.? ?O\.?)\s*(?:number|no\.?|num|#)?\s*[:#]?\s*([A-Z]{0,4}-?\d[\w-]{2,})/i); o.phone = phone; o.email = email;
  if (['bill', 'prices', 'slip'].includes(kind)) { const s = bestName(al('suppliers'), L.slice(0, 12).join(' ')) || bestName(al('suppliers'), text); o.supplierId = s ? s.id : ''; o.lines = lines(text, al('items')); }
  if (kind === 'bill' || kind === 'old') {
    o.num = id(/\binv(?:oice)?\.?\s*(?:number|no\.?|num|#)?\s*[:#]?\s*([A-Z]{0,4}-?\d[\w-]*)/i); o.date = near(L, /\b(invoice )?date\b/i, dates)[0] || D[0] || ''; o.due = near(L, /\bdue\b|\bpay by\b/i, dates)[0] || '';
    const t = [/\b(amount|balance|total) due\b|\bpay this amount\b/i, /\bgrand total\b/i, /(^|[^b\w ])\s*(?<!sub[ -]?)\btotal\b/i].map(r => { const x = near(L.filter(l => !/sub[ -]?total/i.test(l)), r, amounts); return x[x.length - 1]; }).find(Boolean); o.amount = t || Math.max(0, ...amounts(text)) || '';
    if (!o.due && o.date) { const n = /\bnet\s*(\d{1,2})\b/i.exec(text); if (n) o.due = C.addDays(o.date, +n[1]); }
  }
  if (kind === 'old') { const c = bestName(al('customers'), text); o.customerId = c ? c.id : ''; o.num = (/\d+/.exec(o.num) || [''])[0]; }
  if (kind === 'card' || kind === 'order') {
    const at = L.findIndex(l => /^\d{1,6} .*\b(st|street|rd|road|ave|avenue|dr|drive|ln|lane|hwy|highway|blvd|way|ct|court|pkwy|parkway|cir|circle|route|trail)\b/i.test(l)); o.address = at >= 0 ? L[at].replace(/,\s*$/, '') : ''; const z = /([A-Za-z .]+?),?\s+([A-Z]{2})\.?\s+(\d{5})/.exec(L[at + 1] || '') || /,\s*([A-Za-z .]+?),?\s+([A-Z]{2})\.?\s+(\d{5})/.exec(o.address); if (z) { o.city = z[1].trim(); o.state = z[2]; o.zip = z[3]; }
    o.name = L.find(l => /[A-Za-z]{3}/.test(l) && !/@|www|\d{3}[-. )]+\d{3}/.test(l)) || ''; o.contact = id(/\b(?:[Cc]ontact|CONTACT|(?:[Ss]tore )?[Mm]anager|MANAGER|[Aa]ttn|ATTN|[Aa]sk for)\s*[:.]?\s*([A-Z][a-z]+(?: [A-Z][a-z]+)?)/); const c = bestName(al('customers'), text); o.customerId = c ? c.id : '';
  }
  o.text = L.join('\n'); return o;
}

/* ---------- reading the photo ---------- */
let worker = null, onStep = () => {};
const OCR = '../kinfold/ocr/';
async function prepare(file) { // straighten by the photo's own rotation, shrink, and turn it into dark text on white
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(2.5, 2200 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
  const photo = c.toDataURL('image/jpeg', 0.7), im = x.getImageData(0, 0, c.width, c.height), d = im.data, W = c.width, H = c.height, B = 32, bw = Math.ceil(W / B), bh = Math.ceil(H / B), light = new Float32Array(bw * bh);
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const p = (y * W + i) * 4, g = d[p] * 0.3 + d[p + 1] * 0.59 + d[p + 2] * 0.11, b = (y / B | 0) * bw + (i / B | 0); d[p] = g; if (g > light[b]) light[b] = g; }
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const p = (y * W + i) * 4, by = y / B | 0, bx = i / B | 0; let m = 0; for (let a = Math.max(0, by - 1); a <= Math.min(bh - 1, by + 1); a++) for (let b = Math.max(0, bx - 1); b <= Math.min(bw - 1, bx + 1); b++) m = Math.max(m, light[a * bw + b]); const g = Math.max(0, Math.min(255, (d[p] / Math.max(60, m) - 0.35) * 400)); d[p] = d[p + 1] = d[p + 2] = g; } // evens out shadows
  x.putImageData(im, 0, 0); return { canvas: c, photo };
}
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('The text reader could not load. It needs a signal the first time.')); document.head.append(s); });
async function photoText(file, step) {
  onStep = step; const p = await prepare(file); if (!root.Tesseract) await script(OCR + 'tesseract.min.js');
  if (!worker) { const base = new URL(OCR, location.href).href; worker = await root.Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base, workerBlobURL: false, logger: m => { if (m.status === 'recognizing text') onStep(m.progress); } }); await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }); }
  const r = await worker.recognize(p.canvas); return { text: r.data.text, sure: r.data.confidence, photo: p.photo };
}
const Scan = { read, dates, amounts, matchItem, lines, photoText };
if (typeof module !== 'undefined' && module.exports) module.exports = Scan; else root.Scan = Scan;
})(typeof self !== 'undefined' ? self : this);
