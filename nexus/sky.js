// The map: a small 3D projection drawn on a 2D canvas, so it needs no graphics library and works on any phone.
(function () {
'use strict';
const C = Core, INK = '#eef4f7', MUTED = '#a9bfd1', GROUND = '#0f2740', LINE = '#3a5d80';
window.Sky = function (canvas, on) {
  const x = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0, H = 0, D = 1, yaw = 0.5, pitch = 1.02, zoom = 1, panX = 0, panY = 0, dirty = true, idle = true, visible = true, last = 0;
  let nodes = [], byId = new Map(), edges = [], focus = null, route = null, hover = null, hoverE = null, inset = { top: 0, right: 0, bottom: 0, left: 0 }, showRings = true;
  const imgs = new Map(), stars = Array.from({ length: 260 }, (_, i) => { const a = i * 2.39996, y = 1 - 2 * (i + 0.5) / 260, r = Math.sqrt(1 - y * y); return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, m: (i * 7919 % 100) / 100 }; });
  const wake = () => { dirty = true; };
  function size() { const r = canvas.getBoundingClientRect(); D = Math.min(3, devicePixelRatio || 1); W = r.width; H = r.height; canvas.width = Math.round(W * D); canvas.height = Math.round(H * D); wake(); }
  const watch = new ResizeObserver(size); watch.observe(canvas);
  const view = () => { const w = W - inset.right - inset.left, h = H - inset.top - inset.bottom; return { cx: inset.left + w / 2 + panX, cy: inset.top + h / 2 + panY, k: Math.min(w / 20.5, h / 18) * zoom }; };
  function project(p, v) { const cy = Math.cos(yaw), sy = Math.sin(yaw), X = p.x * cy - p.z * sy, Z = p.x * sy + p.z * cy, cp = Math.cos(pitch), sp = Math.sin(pitch), Y = p.y * cp - Z * sp, d = p.y * sp + Z * cp, f = 30 / (30 - d); return { sx: v.cx + X * v.k * f, sy: v.cy - Y * v.k * f, d, f }; }
  function set(o) {
    const fresh = new Map();
    for (const n of o.nodes) { const old = byId.get(n.id); fresh.set(n.id, { ...n, p: old ? old.p : still.matches ? { ...n.to } : { x: n.to.x * 0.2, y: 0, z: n.to.z * 0.2 }, a: old ? old.a : still.matches ? 1 : 0 }); }
    byId = fresh; nodes = [...fresh.values()]; edges = o.edges.filter(e => byId.has(e.a) && byId.has(e.b)); focus = o.focus; route = o.route; showRings = o.rings !== false; hover = byId.has(hover) ? hover : null; hoverE = null;
    for (const n of nodes) if (n.photo && !imgs.has(n.photo)) { const i = new Image(); imgs.set(n.photo, i); i.onload = wake; i.src = n.photo; }
    wake();
  }
  const near = () => { if (route) return new Set(route); if (!focus) return null; const s = new Set(focus); if (focus.length === 1) for (const e of edges) { if (e.a === focus[0]) s.add(e.b); if (e.b === focus[0]) s.add(e.a); } return s; };
  const onRoute = e => route && route.some((r, i) => i && ((e.a === r && e.b === route[i - 1]) || (e.b === r && e.a === route[i - 1])));
  const lit = e => route ? onRoute(e) : !focus ? null : focus.length === 2 ? (focus.includes(e.a) && focus.includes(e.b)) : (e.a === focus[0] || e.b === focus[0]);

  function draw() {
    x.setTransform(D, 0, 0, D, 0, 0); x.fillStyle = GROUND; x.fillRect(0, 0, W, H); if (!W || !H) return;
    const v = view(), nearSet = near(); x.fillStyle = INK;
    for (const s of stars) { const q = project({ x: s.x * 26, y: s.y * 26, z: s.z * 26 }, { cx: v.cx, cy: v.cy, k: Math.max(W, H) / 42 }); if (q.d > 24) continue; x.globalAlpha = 0.12 + s.m * 0.38; const r = 0.5 + s.m * 0.8; x.fillRect(q.sx, q.sy, r, r); }
    x.globalAlpha = 1;
    const taken = [];
    if (showRings) {
      x.strokeStyle = LINE; x.lineWidth = 1; x.font = '500 13px Jost, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      for (const [s, t] of [[7, 'Close'], [3.5, 'Regular'], [0, 'Faded']]) {
        const r = C.ringOf(s); x.beginPath(); for (let i = 0; i <= 72; i++) { const a = i / 72 * Math.PI * 2, q = project({ x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r }, v); i ? x.lineTo(q.sx, q.sy) : x.moveTo(q.sx, q.sy); } x.setLineDash(s ? [] : [3, 5]); x.stroke(); x.setLineDash([]);
        const q = project({ x: -Math.sin(-yaw) * r, y: 0, z: Math.cos(yaw) * r }, v), w = x.measureText(t).width + 12; x.fillStyle = GROUND; x.fillRect(q.sx - w / 2, q.sy - 9, w, 18); x.fillStyle = MUTED; x.fillText(t, q.sx, q.sy); taken.push([q.sx - w / 2, q.sy - 9, q.sx + w / 2, q.sy + 9]);
      }
    }
    for (const n of nodes) n.q = project(n.p, v);
    const order = edges.map(e => ({ e, l: lit(e) })).sort((a, b) => (a.l === true) - (b.l === true) || a.e.s - b.e.s);
    for (const { e, l } of order) {
      const a = byId.get(e.a), b = byId.get(e.b), h = hoverE === e || (!focus && !route && hover && (e.a === hover || e.b === hover));
      x.globalAlpha = Math.min(a.a, b.a) * (h ? 1 : l === null ? (hover ? 0.06 : 0.1 + e.s * 0.05) : l ? 0.55 + e.s * 0.045 : 0.05); x.strokeStyle = C.TYPES[e.type].color; x.lineWidth = (h || l ? 1.2 : 0.6) + e.s * 0.28; if (l && route) x.lineWidth = Math.max(4, x.lineWidth);
      x.beginPath(); x.moveTo(a.q.sx, a.q.sy); x.lineTo(b.q.sx, b.q.sy); x.stroke();
    }
    const base = Math.max(11, Math.min(24, v.k * 0.7 * Math.min(1, Math.sqrt(34 / Math.max(1, nodes.length)) + 0.25)));
    nodes.sort((a, b) => a.q.d - b.q.d);
    for (const n of nodes) {
      const dim = nearSet && !nearSet.has(n.id), r = n.r = base * n.q.f * (n.centre ? 1.35 : 0.8 + n.s * 0.035), { sx, sy } = n.q; x.globalAlpha = n.a;
      x.beginPath(); x.arc(sx, sy, r + 2, 0, 7); x.fillStyle = GROUND; x.fill();
      x.globalAlpha = n.a * (dim ? 0.22 : n.far ? 0.75 : 1); x.beginPath(); x.arc(sx, sy, r, 0, 7); x.fillStyle = n.centre ? '#f6f1df' : n.type ? C.TYPES[n.type].color : '#6f8aa3'; x.fill();
      const im = n.photo && imgs.get(n.photo);
      if (im && im.complete && im.naturalWidth) { const m = Math.min(im.naturalWidth, im.naturalHeight); x.save(); x.beginPath(); x.arc(sx, sy, r - 2, 0, 7); x.clip(); x.drawImage(im, (im.naturalWidth - m) / 2, (im.naturalHeight - m) / 2, m, m, sx - r, sy - r, r * 2, r * 2); x.restore(); }
      else if (r > 8) { x.fillStyle = '#0a1c30'; x.font = `600 ${Math.round(r * 0.78)}px Jost, system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n.initials, sx, sy + r * 0.06); }
      if (hover === n.id || (focus && focus.includes(n.id))) { x.globalAlpha = 1; x.strokeStyle = INK; x.lineWidth = 2.5; x.beginPath(); x.arc(sx, sy, r + 4, 0, 7); x.stroke(); }
    }
    const rank = n => (hover === n.id ? 1e4 : 0) + (focus && focus.includes(n.id) ? 5e3 : 0) + (n.centre ? 3e3 : 0) + (nearSet && nearSet.has(n.id) ? 1e3 : 0) + n.s * 10 + n.q.d;
    x.textAlign = 'center'; x.textBaseline = 'top'; x.lineJoin = 'round';
    for (const n of [...nodes].sort((a, b) => rank(b) - rank(a))) {
      if (nearSet && !nearSet.has(n.id) && hover !== n.id) continue; const big = n.centre || hover === n.id; x.font = `${big ? 600 : 500} ${big ? 16 : 14}px Jost, system-ui, sans-serif`;
      const w = x.measureText(n.name).width, at = t => [n.q.sx - w / 2 - 3, t - 1, n.q.sx + w / 2 + 3, t + 17], clash = b => taken.some(c => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1]) || nodes.some(o => o !== n && Math.hypot(Math.max(b[0], Math.min(o.q.sx, b[2])) - o.q.sx, Math.max(b[1], Math.min(o.q.sy, b[3])) - o.q.sy) < o.r - 1);
      let t = n.q.sy + n.r + 4; if (clash(at(t))) { const up = n.q.sy - n.r - 21; if (!clash(at(up))) t = up; else if (rank(n) < 3e3) continue; } taken.push(at(t));
      x.globalAlpha = n.a; x.strokeStyle = GROUND; x.lineWidth = 4; x.strokeText(n.name, n.q.sx, t); x.fillStyle = INK; x.fillText(n.name, n.q.sx, t);
    }
    x.globalAlpha = 1;
  }
  function frame(t) {
    requestAnimationFrame(frame); if (!visible || document.hidden) { last = t; return; } const dt = Math.min(50, t - last); last = t; let moving = false; const e = still.matches ? 1 : 1 - Math.exp(-dt / 170);
    for (const n of nodes) { for (const k of ['x', 'y', 'z']) { const g = n.to[k] - n.p[k]; if (Math.abs(g) > 0.004) { n.p[k] += g * e; moving = true; } else n.p[k] = n.to[k]; } if (n.a < 1) { n.a = Math.min(1, n.a + dt / 350); moving = true; } }
    if (idle && !focus && !route && !hover && !still.matches && nodes.length > 1) { yaw += dt * 0.00004; moving = true; }
    if (moving || dirty) { dirty = false; draw(); }
  }
  requestAnimationFrame(frame);

  function hit(px, py, touch) {
    let best = null, bd = 1e9; for (const n of nodes) { if (!n.q) continue; const d = Math.hypot(n.q.sx - px, n.q.sy - py); if (d < Math.max(n.r + 4, touch ? 24 : 12) && d < bd) { bd = d; best = n; } }
    if (best) return { node: best.id }; let be = null; bd = touch ? 14 : 7;
    for (const e of edges) { if (lit(e) === false) continue; const a = byId.get(e.a).q, b = byId.get(e.b).q; if (!a || !b) continue; const dx = b.sx - a.sx, dy = b.sy - a.sy, u = Math.max(0, Math.min(1, ((px - a.sx) * dx + (py - a.sy) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(a.sx + u * dx - px, a.sy + u * dy - py) - e.s * 0.1; if (d < bd) { bd = d; be = e; } }
    return be ? { edge: be } : null;
  }
  const pts = new Map(); let moved = 0, pinch = 0;
  const at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const clampZoom = z => Math.max(0.5, Math.min(5, z));
  const zoomAt = (f, px, py) => { const v = view(), z = clampZoom(zoom * f), k = z / zoom; panX += (px - v.cx) * (1 - k); panY += (py - v.cy) * (1 - k); zoom = z; idle = false; wake(); };
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); if (pts.size === 1) moved = 0; else { moved = 99; const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  canvas.addEventListener('pointermove', e => {
    const p = at(e), o = pts.get(e.pointerId);
    if (!o) { const h = hit(p[0], p[1], false), n = h && h.node || null, ed = h && h.edge || null; if (n !== hover || ed !== hoverE) { hover = n; hoverE = ed; canvas.style.cursor = h ? 'pointer' : 'grab'; on.hover(h, p); wake(); } return; }
    const dx = p[0] - o[0], dy = p[1] - o[1]; pts.set(e.pointerId, p); moved += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; panX += dx / 2; panY += dy / 2; wake(); }
    else if (moved > 5) { idle = false; if (e.shiftKey || e.buttons === 2) { panX += dx; panY += dy; } else { yaw += dx * 0.006; pitch = Math.max(0.12, Math.min(1.55, pitch + dy * 0.005)); } wake(); }
  });
  const end = e => { if (!pts.has(e.pointerId)) return; const p = at(e); pts.delete(e.pointerId); if (e.type === 'pointerup' && moved <= 5) { hover = hoverE = null; on.hover(null); on.pick(hit(p[0], p[1], e.pointerType !== 'mouse')); wake(); } };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end); canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerleave', () => { if (hover || hoverE) { hover = hoverE = null; on.hover(null); wake(); } });
  canvas.addEventListener('wheel', e => { e.preventDefault(); const p = at(e); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), p[0], p[1]); }, { passive: false });
  canvas.addEventListener('keydown', e => { const f = { ArrowLeft: () => yaw -= 0.15, ArrowRight: () => yaw += 0.15, ArrowUp: () => pitch = Math.min(1.55, pitch + 0.1), ArrowDown: () => pitch = Math.max(0.12, pitch - 0.1), '+': () => zoom = clampZoom(zoom * 1.2), '=': () => zoom = clampZoom(zoom * 1.2), '-': () => zoom = clampZoom(zoom / 1.2), 0: () => api.reset() }[e.key]; if (f) { e.preventDefault(); idle = false; f(); wake(); } });
  const api = {
    set, size, wake, zoomBy: f => { const v = view(); zoomAt(f, v.cx, v.cy); }, reset: () => { yaw = 0.5; pitch = 1.02; zoom = 1; panX = panY = 0; idle = true; wake(); },
    show: b => { visible = b; if (b) size(); }, inset: o => { inset = { ...inset, ...o }; wake(); }, png: () => { draw(); return canvas.toDataURL('image/png'); },
    where: id => { const n = byId.get(id); return n && n.q ? [n.q.sx, n.q.sy] : null; }, forget: () => { byId = new Map(); }
  };
  if (document.fonts) document.fonts.ready.then(wake);
  return api;
};
})();
