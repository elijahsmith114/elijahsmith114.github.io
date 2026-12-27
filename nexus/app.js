(function () {
'use strict';
const C = Core, $ = s => document.querySelector(s), top = $('#top'), main = $('#main'), panel = $('#panel'), dlg = $('#dlg'), tip = $('#tip');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ICON = { map: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9"/>', people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 5a3.5 3.5 0 0 1 0 6.5M18.5 14.5c2 .8 3 2.7 3.2 5.5"/>', moments: '<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M3.500 10h17M8 2.500V6M16 2.500V6"/>', insights: '<path d="M4 20V11M10 20V4M16 20v-6M21 20H3"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', home: '<path d="M4 4v5h5M20 20v-5h-5M5 15a8 8 0 0 0 14 1M19 9A8 8 0 0 0 5 8"/>', play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', pause: '<path d="M8 5v14M16 5v14"/>', down: '<path d="M6 9l6 6 6-6"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>' };
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const TABS = { map: 'Map', people: 'People', moments: 'Moments', insights: 'Insights' };
const S = { list: [], id: null, demo: false, hello: false, tab: 'map', at: null, type: null, centre: null, panel: null, route: null, q: '', sort: 'close', mq: '', mtype: '', from: '', to: '', more: 60, broken: false };
let u = null, G = null, order = [], play = 0, undo = [];

/* Words */
const plural = (n, w, ws) => n + ' ' + (n === 1 ? w : ws || w + 's');
const date = (s, o = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(s + 'T12:00').toLocaleDateString(undefined, o);
const ago = s => { const d = C.daysBetween(s, C.today()); if (d < 0) return d === -1 ? 'tomorrow' : 'in ' + span(-d); return d === 0 ? 'today' : d === 1 ? 'yesterday' : span(d) + ' ago'; };
const span = d => d < 14 ? plural(d, 'day') : d < 61 ? plural(Math.round(d / 7), 'week') : d < 700 ? plural(Math.round(d / 30.4), 'month') : plural(Math.round(d / 365), 'year');
const list = a => a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const P = id => C.own(u.people, id), nm = id => { const p = P(id); return p ? p.name : 'Someone'; }, nme = id => id === u.meId ? 'you' : nm(id), cap = s => s[0].toUpperCase() + s.slice(1);
const initials = n => { const w = n.trim().split(/\s+/), f = s => Array.from(s)[0] || ''; return (f(w[0]) + (w.length > 1 ? f(w[w.length - 1]) : '')).toUpperCase(); };
const col = t => t ? C.TYPES[t].color : '#6f8aa3';
const av = (id, cls = '') => { const p = P(id); return p.photo ? `<img class="av ${cls}" src="${esc(p.photo)}" alt="">` : `<span class="av ${cls}" style="--c:${id === u.meId ? '#f6f1df' : col(C.mainType(G, id))}" aria-hidden="true">${esc(initials(p.name))}</span>`; };
const bar = (s, t) => `<span class="bar" role="img" aria-label="Closeness ${Math.round(s)} out of 10"><i style="width:${Math.max(3, s * 10)}%;--c:${col(t)}"></i></span>`;
const typeOpts = v => C.TYPE_KEYS.map(k => `<option value="${k}"${k === v ? ' selected' : ''}>${C.TYPES[k].label}</option>`).join('');
const closeOpts = v => [1, 2, 3].map(k => `<option value="${k}"${k === +v ? ' selected' : ''}>${C.CLOSE[k].label}</option>`).join('');
const peopleOpts = (v, none) => `<option value="">${none}</option>` + byName().map(p => `<option value="${p.id}"${p.id === v ? ' selected' : ''}>${esc(p.name)}${p.id === u.meId && p.name !== 'You' ? ' (you)' : ''}</option>`).join('');
const byName = () => Object.values(u.people).sort((a, b) => a.name.localeCompare(b.name));
const moments = () => Object.values(u.moments).sort((a, b) => b.date.localeCompare(a.date) || b.t - a.t);

/* Saving and changing */
const recompute = () => { G = C.graph(u); order = C.circles(G, S.centre).flat(); };
function use(x) { u = x; S.id = x.id; S.centre = x.meId; S.panel = S.route = S.at = S.type = null; S.q = S.mq = S.mtype = S.from = S.to = ''; undo = []; stop(); recompute(); sky.forget(); if (!S.demo && !S.hello) try { localStorage.nexusLast = x.id; } catch { } }
async function persist() { if (S.demo || S.hello) return; try { await Store.save(u); S.broken = false; } catch (e) { S.broken = true; toast('This browser could not save. Download a backup from the menu.'); } }
function change(label, f) {
  const before = JSON.stringify(u); try { f(u); } catch (e) { u = JSON.parse(before); toast(e.message); return false; }
  undo.push(before); if (undo.length > 30) undo.shift(); swap(); persist(); render(); if (label) toast(label, 'Undo', undoLast); return true;
}
function swap() { const i = S.list.findIndex(x => x.id === u.id); if (i >= 0) S.list[i] = u; if (!P(S.centre)) S.centre = u.meId; recompute(); fixPanel(); }
function fixPanel() { const p = S.panel; if (p && !(p.kind === 'person' ? P(p.id) : p.kind === 'pair' ? P(p.a) && P(p.b) : C.own(u.moments, p.id))) S.panel = null; if (S.route && S.route.some(x => !P(x))) S.route = null; }
function undoLast() { if (!undo.length) return toast('Nothing to undo'); u = C.restore(u, JSON.parse(undo.pop())); swap(); persist(); render(); toast('Undone'); }
let tt; function toast(msg, act, f) { clearTimeout(tt); const t = $('#toast'); t.innerHTML = `<div><span></span>${act ? `<button type="button">${act}</button>` : ''}</div>`; t.querySelector('span').textContent = msg; if (act) t.querySelector('button').onclick = () => { t.innerHTML = ''; f(); }; else t.firstChild.style.paddingRight = '20px'; if (dlg.open) dlg.append(t); else document.body.append(t); tt = setTimeout(() => t.innerHTML = '', act ? 7000 : 3500); }

/* The map */
const sky = Sky($('#sky'), {
  pick(h) { if (S.hello) return; S.route = null; if (!h) open(null); else if (h.node) { const p = S.panel; open(p && p.kind === 'person' && p.id === h.node ? null : { kind: 'person', id: h.node }); } else open({ kind: 'pair', a: h.edge.a, b: h.edge.b }); },
  hover(h, p) { if (!h || !h.edge || S.hello) { tip.hidden = true; return; } const e = h.edge; tip.textContent = `${nm(e.a)} and ${nm(e.b)}: ${C.TYPES[e.type].label.toLowerCase()}, ${plural(e.n, 'moment')}`; tip.hidden = false; tip.style.left = Math.max(110, Math.min(innerWidth - 110, p[0])) + 'px'; tip.style.top = Math.max(50, p[1]) + 'px'; }
});
function paint() {
  const g = S.at || S.type ? C.graph(u, { at: S.at || C.today(), types: S.type ? new Set([S.type]) : null }) : G, pos = C.layout(g, S.centre, order), p = S.panel;
  const nodes = Object.values(u.people).map(x => { const q = pos.get(x.id); return { id: x.id, name: x.id === u.meId ? 'You' : x.name, initials: initials(x.name), photo: x.photo, type: C.mainType(g, x.id), centre: x.id === S.centre, s: q.s, far: q.far, to: { x: q.x, y: q.y, z: q.z } }; });
  const edges = [...g.edges.values()].filter(e => e.strength > 0.15).map(e => ({ a: e.a, b: e.b, s: e.strength, type: e.main, n: e.moments.length }));
  const focus = !p ? null : p.kind === 'person' ? [p.id] : p.kind === 'pair' ? [p.a, p.b] : u.moments[p.id].who.length ? u.moments[p.id].who : null;
  sky.set({ nodes, edges, route: S.route, focus: focus && p.kind === 'moment' && focus.length < 3 ? focus : p && p.kind === 'moment' ? null : focus, rings: nodes.length > 1 });
  const small = innerWidth <= 820; sky.inset(S.hello ? (innerWidth > 820 ? { top: 0, right: 0, bottom: 0, left: innerWidth * 0.4 } : { top: 10, right: 0, bottom: innerHeight * 0.55, left: 0 }) : { left: 0, top: $('.note') && (innerWidth > 820 || !S.panel) ? 168 : 104, right: S.panel && !small ? 376 : 0, bottom: small ? (S.panel ? Math.min(panel.offsetHeight, innerHeight * 0.54) + 60 : 130) : 80 });
}
const firstDay = () => { const d = [...Object.values(u.moments).map(m => m.date), ...Object.values(u.ties).map(t => t.since).filter(Boolean)].sort()[0]; return d && d < C.today() ? d : null; };
function stop() { if (play) clearInterval(play); play = 0; }
function togglePlay() {
  if (play) { stop(); return timeUI(); } const a = C.num(firstDay()), b = C.num(C.today()); let now = S.at ? C.num(S.at) : a; if (now >= b) now = a; const step = Math.max(1, (b - a) / 160);
  S.at = C.fromNum(Math.round(now)); play = setInterval(() => { now += step; if (now >= b) { S.at = null; stop(); } else S.at = C.fromNum(Math.round(now)); timeUI(); paint(); }, 80); timeUI(); paint();
}
function timeUI() { const r = $('#when'); if (!r) return; r.value = C.num(S.at || C.today()); r.setAttribute('aria-valuetext', S.at ? date(S.at) : 'Today'); $('#whenout').textContent = S.at ? date(S.at, { month: 'short', year: 'numeric' }) : 'Today'; const b = $('[data-do=play]'); b.innerHTML = ic(play ? 'pause' : 'play'); b.setAttribute('aria-label', play ? 'Pause' : 'Play your history'); }

/* Screens */
function render() {
  document.title = S.hello ? 'Nexus' : `${TABS[S.tab]} · ${u.name} · Nexus`; panel.hidden = !S.panel || S.hello; document.body.classList.toggle('side', !panel.hidden);
  if (S.hello) { top.innerHTML = ''; main.className = 'map'; main.innerHTML = hello(); sky.show(true); return paint(); }
  top.innerHTML = `<button class="uni" data-do="menu" aria-label="Menu for ${esc(u.name)}"><img src="icon.svg" alt="" style="border-radius:9px"><span>${esc(u.name)}</span>${ic('down')}</button><nav aria-label="Main">${Object.keys(TABS).map(k => `<a href="#${k}"${k === S.tab ? ' aria-current="page"' : ''}>${ic(k)}${TABS[k]}</a>`).join('')}</nav><button class="btn main" data-do="moment">${ic('plus')}Log moment</button>`;
  const keep = main.scrollTop, was = main.dataset.tab; main.dataset.tab = S.tab; main.className = S.tab === 'map' ? 'map' : 'page';
  main.innerHTML = ({ map: mapUI, people: peopleUI, moments: momentsUI, insights: insightsUI })[S.tab](); main.scrollTop = was === S.tab ? keep : 0;
  if (!panel.hidden) { const k = JSON.stringify(S.panel), same = panel.dataset.k === k, y = panel.scrollTop; panel.dataset.k = k; panel.innerHTML = ({ person: personUI, pair: pairUI, moment: momentUI })[S.panel.kind](S.panel); panel.scrollTop = same ? y : 0; } else panel.dataset.k = '';
  sky.show(S.tab === 'map'); $('#sky').style.visibility = S.tab === 'map' ? '' : 'hidden'; if (S.tab === 'map') { timeUI(); paint(); } else tip.hidden = true;
}
function open(p) { const from = document.activeElement; S.panel = p; if (!p || p.kind !== 'keep') render(); if (p) panel.focus({ preventScroll: true }); else if (from && from.closest('#panel')) main.focus({ preventScroll: true }); }
const hello = () => `<div class="hello"><div><h1>Map the people in your life</h1><p>Log the moments you share, and see who is close, who has gone quiet and who should meet. Everything stays on this device.</p>
<form data-form="start"><label class="skip" for="myname">Your name</label><input id="myname" name="name" placeholder="Your name" required maxlength="80" autocomplete="given-name"><button class="btn main">Start my map</button></form>
<div class="row wrap"><button class="btn text" data-do="demo">Look around an example</button><button class="btn text" data-do="file">Open a Nexus file</button></div></div></div>`;
const demoNote = () => S.demo ? `<div class="note"><span class="grow">Example with invented people. Changes here are not saved.</span><button class="btn main" data-do="leave">Start mine</button></div>` : '';
function mapUI() {
  const n = Object.keys(u.people).length, d0 = firstDay(), used = new Set(); for (const e of G.edges.values()) for (const t in e.types) used.add(t);
  const seat = S.centre !== u.meId ? `<div class="note"><span class="grow">Seen from ${esc(nm(S.centre))}'s side</span><button class="btn" data-do="seat" data-id="${u.meId}">Back to me</button></div>` : S.route ? `<div class="note"><span class="grow">${esc(cap(nme(S.route[0])))} to ${esc(nme(S.route[S.route.length - 1]))}: ${plural(S.route.length - 1, 'step')}</span><button class="btn" data-do="unroute">Clear</button></div>` : demoNote();
  return (used.size > 1 || S.type ? `<div class="types" role="group" aria-label="Show one kind of link">${[...new Set([...used, ...(S.type ? [S.type] : [])])].sort((a, b) => C.TYPE_KEYS.indexOf(a) - C.TYPE_KEYS.indexOf(b)).map(t => `<button class="chip" data-do="type" data-t="${t}" aria-pressed="${S.type === t}"><i style="--c:${col(t)}"></i>${C.TYPES[t].label}</button>`).join('')}</div>` : '') + seat +
    `<div class="tools"><button class="ico" data-do="zin" aria-label="Zoom in">${ic('plus')}</button><button class="ico" data-do="zout" aria-label="Zoom out">${ic('minus')}</button><button class="ico" data-do="zfit" aria-label="Reset the view">${ic('home')}</button></div>` +
    (n < 2 ? `<div class="center"><h2>Who is in your life?</h2><p>Add a few people, or paste a whole list of names. They appear around you, closer when you share more.</p><div class="row wrap"><button class="btn main" data-do="people">Add people</button><button class="btn" data-do="person">Add one with details</button></div></div>`
      : d0 ? `<div class="time"><button class="ico" data-do="play" aria-label="Play your history">${ic('play')}</button><input type="range" id="when" min="${C.num(d0)}" max="${C.num(C.today())}" aria-label="Show the map on an earlier date"><output id="whenout"></output></div>`
        : `<div class="time" style="padding-left:20px"><span class="grow">Log a moment you shared to bring the map to life.</span></div>`);
}
const seen = (id, e = G.get(u.meId, id)) => { const e2 = e; return !e2 ? 'Not linked to you' : e2.last ? C.word(e2.strength) + ', together ' + ago(e2.last) : C.word(e2.strength) + ', no moments logged'; };
function peopleRows() {
  const q = S.q.trim().toLowerCase(), s = id => { const e = G.get(u.meId, id); return e ? e.strength : -1; }, l = id => { const e = G.get(u.meId, id); return e && e.last ? e.last : ''; };
  const ps = byName().filter(p => p.id !== u.meId && (!q || (p.name + ' ' + (p.note || '')).toLowerCase().includes(q))); if (S.sort === 'close') ps.sort((a, b) => s(b.id) - s(a.id)); if (S.sort === 'quiet') ps.sort((a, b) => l(a.id).localeCompare(l(b.id)));
  if (!ps.length) return `<p class="mute">${q ? `Nobody matches “${esc(S.q)}”.` : 'Nobody here yet.'}</p>`;
  return `<div class="people">${ps.map(p => { const e = G.get(u.meId, p.id); return `<button class="li" data-do="show" data-id="${p.id}">${av(p.id)}<span class="grow"><b>${esc(p.name)}</b><small>${seen(p.id)}</small></span>${e ? bar(e.strength, e.main) : ''}</button>`; }).join('')}</div>`;
}
const peopleUI = () => `<div class="row wrap"><h2 class="grow">${plural(Object.keys(u.people).length - 1, 'person', 'people')}</h2><button class="btn" data-do="people">Paste a list</button><button class="btn" data-do="person">${ic('plus')}Add person</button></div><div class="bar2"><input id="pq" type="search" class="grow" style="flex:2 1 200px;width:auto" placeholder="Search names and notes" aria-label="Search people" value="${esc(S.q)}"><select id="psort" style="flex:1 1 170px;width:auto" aria-label="Sort people">${[['close', 'Closest first'], ['quiet', 'Longest since'], ['name', 'By name']].map(([k, t]) => `<option value="${k}"${S.sort === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div><div id="plist">${peopleRows()}</div>`;
const mrow = m => `<button class="li" data-do="showm" data-id="${m.id}"><i class="dot" style="--c:${col(m.type)}"></i><span class="grow"><b>${esc(m.name)}</b><small>${date(m.date, m.date.slice(0, 4) === C.today().slice(0, 4) ? { weekday: 'short', day: 'numeric', month: 'short' } : undefined)}${m.place ? ', ' + esc(m.place) : ''}</small></span><span class="mute sm">${plural(m.who.length, 'person', 'people')}</span></button>`;
function momentRows() {
  const q = S.mq.trim().toLowerCase(), ms = moments().filter(m => (!S.mtype || m.type === S.mtype) && (!q || [m.name, m.place, m.note, ...m.who.map(nm)].join(' ').toLowerCase().includes(q))), T = C.today();
  if (!ms.length) return `<p class="mute">${q || S.mtype ? 'No moments match.' : 'Dinners, trips, games, calls: log one and everyone who was there gets linked.'}</p>`;
  const soon = ms.filter(m => m.date > T).reverse(), past = ms.filter(m => m.date <= T), groups = []; for (const m of past.slice(0, S.more)) { const k = m.date.slice(0, 7); if (!groups.length || groups[groups.length - 1][0] !== k) groups.push([k, []]); groups[groups.length - 1][1].push(m); }
  const sec = (t, l) => `<section class="month"><h3>${t}</h3><div>${l.map(mrow).join('')}</div></section>`;
  return (soon.length ? sec('Coming up', soon) : '') + groups.map(([k, l]) => sec(date(k + '-01', { month: 'short', year: 'numeric' }), l)).join('') + (past.length > S.more ? `<button class="btn" data-do="more">Show older moments</button>` : '');
}
const momentsUI = () => `<h2>${plural(Object.keys(u.moments).length, 'moment')}</h2><div class="bar2"><input id="mq" type="search" style="flex:2 1 200px;width:auto" placeholder="Search moments, places and people" aria-label="Search moments" value="${esc(S.mq)}"><select id="mt" style="flex:1 1 170px;width:auto" aria-label="Kind of moment"><option value="">All kinds</option>${typeOpts(S.mtype)}</select></div><div id="mlist">${momentRows()}</div>`;

function insightsUI() {
  const people = Object.keys(u.people).length - 1; if (people < 2 || !G.edges.size) return `<h2>Insights</h2><p class="mute" style="margin-top:8px">Add a few people and log some moments first. This page then shows who to catch up with, who links your circles, and who should meet.</p>`;
  const cu = C.catchUp(u).slice(0, 6), br = C.bridges(G, u.meId).slice(0, 5), it = C.introductions(u, G, 5), cs = C.circles(G, u.meId).filter(c => c.length > 1), top5 = G.adj.get(u.meId).slice(0, 5), all = people * (people - 1) / 2;
  const why = x => x.since === null ? 'No moments logged yet' : `${span(x.since)} since you met. ${x.why === 'chosen' ? 'You wanted every ' + span(x.limit).replace(/^1 /, '') : x.why === 'usual' ? 'Longer than usual for you two' : 'You have met once'}`;
  const li = (id, small, right = '') => `<button class="li" data-do="show" data-id="${id}">${av(id)}<span class="grow"><b>${esc(nm(id))}</b><small>${small}</small></span>${right}</button>`;
  return `<div class="ins"><section><h2>Time to catch up</h2>${cu.length ? cu.map(x => `<div class="row">${li(x.id, why(x))}</div>`).join('') : '<p class="mute">You are up to date with everyone.</p>'}</section>
<section><h2>Closest to you</h2>${top5.map(({ id, e }) => li(id, e.last ? 'Together ' + ago(e.last) : 'No moments logged', bar(e.strength, e.main))).join('') || '<p class="mute">Nobody is linked to you yet.</p>'}</section>
<section class="full"><h2>How two people connect</h2><div class="two" style="margin-top:10px"><select id="rfrom" aria-label="From">${peopleOpts(S.from, 'From…')}</select><select id="rto" aria-label="To">${peopleOpts(S.to, 'To…')}</select></div><div id="route">${routeUI()}</div></section>
<section><h2>Should meet</h2><p class="mute sm">You know both, and nothing you have logged links them.</p>${it.map(x => `<button class="li" data-do="pair" data-a="${x.a}" data-b="${x.b}"><span class="pair">${av(x.a)}${av(x.b)}</span><span class="grow"><b>${esc(nm(x.a))} and ${esc(nm(x.b))}</b><small>${[x.mutual.length ? 'Both know ' + (x.mutual.length > 2 ? plural(x.mutual.length, 'of the same people', 'of the same people') : esc(list(x.mutual.map(nm)))) : '', x.shared.length ? 'Both share ' + list(x.shared.slice(0, 2).map(t => C.TYPES[t].label.toLowerCase())) + ' with you' : ''].filter(Boolean).join('. ')}</small></span></button>`).join('') || '<p class="mute">No suggestions yet.</p>'}</section>
<section><h2>Bridges between circles</h2><p class="mute sm">Leaving you out, these people sit on the shortest route between the most others.</p>${br.map(x => li(x.id, `On the route for ${Math.max(1, Math.round(x.pairs / all * 100))}% of pairs`, `<span class="bar"><i style="width:${x.pairs / br[0].pairs * 100}%"></i></span>`)).join('') || '<p class="mute">Nobody stands out yet.</p>'}</section>
<section class="full"><h2>Your circles</h2><p class="mute sm">People who share the most moments with each other.</p>${cs.map(c => { const t = {}; for (const e of G.edges.values()) if (c.includes(e.a) && c.includes(e.b)) for (const k in e.types) t[k] = (t[k] || 0) + e.types[k]; const k = Object.keys(t).sort((a, b) => t[b] - t[a])[0]; return `<div class="row" style="padding-block:8px;align-items:flex-start"><i class="dot" style="--c:${col(k)};margin-top:7px"></i><p class="grow"><b style="font-weight:600">${k ? C.TYPES[k].label : 'Circle'}</b><br>${c.map(id => `<button data-do="show" data-id="${id}" style="padding:4px 0;text-decoration:underline;text-underline-offset:4px;text-decoration-color:var(--line)">${esc(nm(id))}</button>`).join(', ')}</p></div>`; }).join('')}</section></div>`;
}
function routeUI() {
  if (!S.from || !S.to || !P(S.from) || !P(S.to)) return ''; if (S.from === S.to) return '<p class="mute" style="margin-top:12px">Pick two different people.</p>'; const r = C.path(G, S.from, S.to); if (!r) return '<p class="mute" style="margin-top:12px">Nothing you have logged connects them.</p>';
  return `<div class="route">${r.map((id, i) => `${i ? `<span class="mute row" style="gap:4px"><i class="dot" style="--c:${col(G.get(r[i - 1], id).main)}"></i>${ic('arrow')}</span>` : ''}<button class="chip" data-do="show" data-id="${id}">${esc(cap(nme(id)))}</button>`).join('')}</div><button class="btn" data-do="route">Show on the map</button>`;
}

/* Side panel */
const head = (h, sub, a = '') => `<div class="row" style="align-items:flex-start"><div class="row grow" style="gap:14px">${a}<div><h2 style="overflow-wrap:anywhere">${h}</h2><p class="mute">${sub}</p></div></div><button class="ico" data-do="close" aria-label="Close" style="margin:-8px -10px 0 0">${ic('x')}</button></div>`;
const tieRow = (t, me) => `<button class="li" data-do="tie" data-id="${t.id}"><i class="dot" style="--c:${col(t.type)}"></i><span class="grow"><b>${esc(t.label || C.CLOSE[t.close].label)}</b><small>${me ? 'With ' + esc(nme(t.a === me ? t.b : t.a)) + ', ' : ''}${C.TYPES[t.type].label.toLowerCase()}</small></span><span class="mute sm">Edit</span></button>`;
function personUI({ id }) {
  const p = P(id), me = id === u.meId, e = G.get(u.meId, id), links = G.adj.get(id), ms = moments().filter(m => m.who.includes(id)), ties = Object.values(u.ties).filter(t => t.a === id || t.b === id), r = !me && !e ? C.path(G, u.meId, id) : null, all = S.panel.all;
  return head(esc(p.name), me ? 'This is you' : seen(id), av(id, 'lg')) + (r ? `<p style="margin-top:12px">You could reach ${esc(p.name)} through ${esc(list(r.slice(1, -1).map(nm)))}.</p>` : '') + (p.note ? `<p style="margin-top:12px;white-space:pre-wrap;overflow-wrap:anywhere">${esc(p.note)}</p>` : '') +
    `<div class="row wrap" style="margin-top:16px;gap:8px">${me ? '' : `<button class="btn main" data-do="moment" data-with="${id}">Log a moment</button>`}<button class="btn" data-do="person" data-id="${id}">Edit</button>${S.centre !== id ? `<button class="btn" data-do="seat" data-id="${id}">${me ? 'Centre on me' : 'See their side'}</button>` : ''}</div>
<section><h3>${me ? 'Closest people' : 'Closest to ' + esc(p.name)}</h3><div class="neg">${links.slice(0, all ? 999 : 6).map(({ id: o, e }) => `<button class="li" data-do="${o === u.meId || me ? 'show' : 'pair'}" data-id="${o}" data-a="${id}" data-b="${o}">${av(o, 's')}<span class="grow"><b>${esc(o === u.meId ? 'You' : nm(o))}</b></span>${bar(e.strength, e.main)}</button>`).join('')}</div>${links.length > 6 && !all ? `<button class="btn text" data-do="all">Show all ${links.length}</button>` : links.length ? '' : '<p class="mute">No links yet. Log a moment or add a standing link.</p>'}</section>
<section><h3>Standing links</h3><div class="neg">${ties.map(t => tieRow(t, id)).join('')}</div><button class="btn text" style="margin-left:-10px" data-do="tie" data-a="${id}">Add a link, such as sister or colleague</button></section>
<section><h3>${plural(ms.length, 'moment')}</h3><div class="neg">${ms.slice(0, all ? 999 : 8).map(mrow).join('')}</div>${ms.length > 8 && !all ? '<button class="btn text" data-do="all">Show all</button>' : ''}</section>`;
}
function pairUI({ a, b }) {
  const e = G.get(a, b), ms = moments().filter(m => m.who.includes(a) && m.who.includes(b)), ties = Object.values(u.ties).filter(t => C.pairKey(t.a, t.b) === C.pairKey(a, b)), nb = new Set(G.adj.get(b).map(x => x.id)), mut = G.adj.get(a).map(x => x.id).filter(x => nb.has(x));
  return head(`${esc(cap(nme(a)))} and ${esc(nme(b))}`, e ? C.word(e.strength) + (e.last ? ', together ' + ago(e.last) : '') : 'Not linked yet', `<span class="pair">${av(a)}${av(b)}</span>`) + (e ? `<div class="row" style="margin-top:14px">${bar(e.strength, e.main)}<span class="mute">${Object.keys(e.types).sort((x, y) => e.types[y] - e.types[x]).map(t => C.TYPES[t].label).join(', ')}</span></div>` : '') +
    `<div class="row wrap" style="margin-top:16px;gap:8px"><button class="btn main" data-do="moment" data-with="${a},${b}">Log a moment</button><button class="btn" data-do="tie" data-a="${a}" data-b="${b}">Add a link</button></div><div class="row wrap" style="margin-top:8px;gap:0;margin-left:-10px"><button class="btn text" data-do="show" data-id="${a}">${esc(cap(nme(a)))}</button><button class="btn text" data-do="show" data-id="${b}">${esc(cap(nme(b)))}</button></div>` +
    (ties.length ? `<section><h3>Standing links</h3><div class="neg">${ties.map(t => tieRow(t)).join('')}</div></section>` : '') + `<section><h3>${plural(ms.length, 'moment')} together</h3><div class="neg">${ms.map(mrow).join('')}</div></section>` + (mut.length ? `<section><h3>Both know</h3><p>${esc(list(mut.map(nme)))}</p></section>` : '');
}
function momentUI({ id }) {
  const m = u.moments[id];
  return head(esc(m.name), `${date(m.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${m.place ? '<br>' + esc(m.place) : ''}`) + `<p class="row" style="margin-top:10px"><i class="dot" style="--c:${col(m.type)}"></i>${C.TYPES[m.type].label}</p>${m.note ? `<p style="margin-top:12px;white-space:pre-wrap;overflow-wrap:anywhere">${esc(m.note)}</p>` : ''}<div class="row wrap" style="margin-top:16px;gap:8px"><button class="btn" data-do="moment" data-id="${id}">Edit</button><button class="btn" data-do="moment" data-again="${id}">Log it again</button></div><section><h3>Who was there</h3><div class="neg">${m.who.map(w => `<button class="li" data-do="show" data-id="${w}">${av(w, 's')}<b>${esc(w === u.meId ? 'You' : nm(w))}</b></button>`).join('')}</div></section>`;
}

/* Dialogs */
let dirty = false, onSubmit = null;
function dialog(html, submit) { onSubmit = submit; dirty = false; dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; const f = dlg.querySelector('[autofocus]'); if (f) f.focus(); }
const dhead = t => `<div class="row"><h2 id="dlgt" class="grow">${t}</h2><button type="button" class="ico" data-do="dclose" aria-label="Close" style="margin-right:-10px">${ic('x')}</button></div>`;
const shut = force => { if (!force && dirty && !confirm('Close without saving?')) return; dirty = false; dlg.close(); };
dlg.addEventListener('cancel', e => { if (dirty) { e.preventDefault(); shut(); } });
dlg.addEventListener('close', () => { document.body.append($('#toast')); dlg.innerHTML = ''; });
dlg.addEventListener('input', () => { dirty = true; });
const err = m => { const e = dlg.querySelector('.err'); if (e) { e.textContent = m; e.scrollIntoView({ block: 'nearest' }); } };
const foot = (save, delDo) => `<p class="err" role="alert"></p><div class="foot">${delDo ? `<button type="button" class="btn text red" data-do="${delDo}" style="margin-right:auto">Delete</button>` : ''}<button type="button" class="btn" data-do="dclose">Cancel</button><button class="btn main">${save}</button></div>`;

function personForm(id) {
  const p = id ? P(id) : { name: '' }, me = id === u.meId; let photo = p.photo;
  dialog(`<form>${dhead(id ? 'Edit ' + esc(p.name) : 'Add a person')}<div class="row" style="gap:16px"><span id="ph"></span><div><button type="button" class="btn" id="phb">Choose a photo</button> <button type="button" class="btn text" id="phx">Remove</button><input type="file" id="phf" accept="image/*" hidden></div></div>
<div><label for="fn">Name</label><input id="fn" name="name" required maxlength="80" value="${esc(p.name)}"${id ? '' : ' autofocus'}></div>
${id ? '' : `<div class="two"><div><label for="ft">How you know them</label><select id="ft" name="type"><option value="">Not linked to me</option>${typeOpts('social')}</select></div><div><label for="fc">How close</label><select id="fc" name="close">${closeOpts(2)}</select></div></div>`}
${me ? '' : `<div><label for="fe">Keep in touch</label><select id="fe" name="every">${[[0, 'Remind me when it has been longer than usual'], [7, 'Every week'], [14, 'Every two weeks'], [30, 'Every month'], [90, 'Every 3 months'], [180, 'Every 6 months'], [365, 'Every year']].map(([k, t]) => `<option value="${k}"${(p.every || 0) === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`}
<div><label for="fo">Private note</label><textarea id="fo" name="note" maxlength="4000" placeholder="Birthday, kids' names, what to ask about next time">${esc(p.note)}</textarea></div>${foot(id ? 'Save' : 'Add person', id && !me ? 'delperson' : '')}</form>`, f => {
    const name = f.name.trim(); if (!name) return err('Enter a name.'); if (byName().some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return err(`${name} is already here. Add a surname or initial to tell them apart.`);
    let nid; shut(true); if (change(id ? 'Saved' : `${name} added`, u => { nid = C.put(u, 'people', { ...(id ? { id } : {}), name, note: f.note.trim(), photo: photo || '', ...(me ? {} : { every: +f.every }) }); if (!id && f.type) C.put(u, 'ties', { a: u.meId, b: nid, type: f.type, close: +f.close }); })) open({ kind: 'person', id: nid });
  });
  dlg.dataset.id = id || ''; const show = () => { const n = $('#fn').value || '?'; $('#ph').innerHTML = photo ? `<img class="av lg" src="${esc(photo)}" alt="">` : `<span class="av lg">${esc(initials(n))}</span>`; $('#phx').hidden = !photo; }; show();
  $('#fn').oninput = show; $('#phb').onclick = () => $('#phf').click(); $('#phx').onclick = () => { photo = ''; dirty = true; show(); };
  $('#phf').onchange = async e => { const file = e.target.files[0]; if (!file) return; try { photo = await shrink(file); dirty = true; if ($('#ph')) show(); } catch { err('That picture could not be opened. Try a JPEG or PNG.'); } };
}
async function shrink(file) { const url = URL.createObjectURL(file); try { const i = new Image(); i.src = url; await i.decode(); const c = document.createElement('canvas'), n = 192, m = Math.min(i.naturalWidth, i.naturalHeight); c.width = c.height = n; c.getContext('2d').drawImage(i, (i.naturalWidth - m) / 2, (i.naturalHeight - m) / 2, m, m, 0, 0, n, n); return c.toDataURL('image/jpeg', 0.82); } finally { URL.revokeObjectURL(url); } }
function pasteForm() {
  dialog(`<form>${dhead('Add people')}<div><label for="pn">Names, one per line or separated by commas</label><textarea id="pn" name="names" style="min-height:170px" autofocus required placeholder="Ana Lopes&#10;Ben&#10;Chidi"></textarea></div><div class="two"><div><label for="pt">How you know them</label><select id="pt" name="type"><option value="">Not linked to me</option>${typeOpts('social')}</select></div><div><label for="pc">How close</label><select id="pc" name="close">${closeOpts(1)}</select></div></div><p class="mute sm">You can change this for each person later. Add family, work and friends in separate lists to set the right kind.</p>${foot('Add people')}</form>`, f => {
    let r; const probe = JSON.parse(JSON.stringify(u)); r = C.addNames(probe, f.names, null); if (!r.added.length) return err(r.skipped.length ? 'Everyone on this list is already here.' : 'Enter at least one name.');
    shut(true); change(`${plural(r.added.length, 'person', 'people')} added${r.skipped.length ? `, ${r.skipped.length} already here` : ''}`, u => { C.addNames(u, f.names, f.type ? { type: f.type, close: +f.close } : null); });
  });
}
function momentForm({ id, again, withIds = [] }) {
  const src = id || again, m = src ? u.moments[src] : { name: '', type: 'social', date: C.today(), who: [u.meId, ...withIds.filter(x => x !== u.meId && P(x))] }, who = new Set(m.who), fresh = new Map(); let q = '';
  const near = byName().sort((a, b) => (b.id === u.meId) - (a.id === u.meId) || strength(b.id) - strength(a.id));
  dialog(`<form>${dhead(id ? 'Edit moment' : 'Log a moment')}<div><label for="mn">What was it?</label><input id="mn" name="name" required maxlength="120" placeholder="Dinner at Rosa's" value="${esc(m.name)}"${id ? '' : ' autofocus'}></div>
<div class="two"><div><label for="md">Date</label><input id="md" name="date" type="date" required value="${again ? C.today() : m.date}"></div><div><label for="mk">Kind</label><select id="mk" name="type">${typeOpts(m.type)}</select></div></div>
<div><label for="mw">Who was there?</label><input id="mw" placeholder="Search, or type a new name" autocomplete="off" enterkeyhint="done"><div class="pick" id="mp" role="group" aria-label="People"></div><p class="mute sm" id="mc" aria-live="polite" style="margin-top:6px"></p></div>
<div><label for="ml">Place <span class="mute">(optional)</span></label><input id="ml" name="place" maxlength="120" value="${esc(m.place)}"></div><div><label for="mo">Private note <span class="mute">(optional)</span></label><textarea id="mo" name="note" maxlength="4000">${esc(m.note)}</textarea></div>${foot(id ? 'Save' : 'Log moment', id ? 'delmoment' : '')}</form>`, f => {
    if (q.trim()) { addTyped(); } if (who.size < 2) return err('Pick at least two people, so there is a link to make.'); if (!C.isDate(f.date)) return err('Enter a date.'); if (!f.name.trim()) return err('Give it a name.');
    let nid; shut(true); const ok = change(id ? 'Saved' : 'Moment logged', u => { for (const [k, n] of fresh) if (who.has(k)) C.put(u, 'people', { id: k, name: n }); nid = C.put(u, 'moments', { ...(id ? { id } : {}), name: f.name.trim(), type: f.type, date: f.date, place: f.place.trim(), note: f.note.trim(), who: [...who] }); });
    if (ok) { S.route = null; open({ kind: 'moment', id: nid }); }
  });
  dlg.dataset.id = id || '';
  const entries = () => [...[...fresh].map(([id, name]) => ({ id, name })), ...near], label = p => p.id === u.meId && p.name !== 'You' ? p.name + ' (you)' : p.name;
  const pick = () => { const k = q.trim().toLowerCase(), es = entries().filter(p => k ? p.name.toLowerCase().includes(k) : true).sort((a, b) => k ? 0 : who.has(b.id) - who.has(a.id)), exact = es.some(p => p.name.toLowerCase() === k); $('#mp').innerHTML = es.slice(0, 60).map(p => `<button type="button" class="chip" data-who="${p.id}" aria-pressed="${who.has(p.id)}">${esc(label(p))}</button>`).join('') + (k && !exact ? `<button type="button" class="chip" data-who="+">${ic('plus')}Add “${esc(q.trim())}”</button>` : ''); $('#mc').textContent = plural(who.size, 'person', 'people') + ' picked' + (es.length > 60 ? '. Search to find more.' : ''); };
  function addTyped() { const n = q.trim().replace(/\s+/g, ' ').slice(0, 80); if (!n) return; const es = entries(), hit = es.find(p => p.name.toLowerCase() === n.toLowerCase()) ; if (hit) who.add(hit.id); else { const k = C.uid(); fresh.set(k, n); who.add(k); } q = $('#mw').value = ''; pick(); }
  $('#mw').oninput = e => { q = e.target.value; pick(); };
  $('#mw').onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); const k = q.trim().toLowerCase(); if (!k) return; const es = entries().filter(p => p.name.toLowerCase().includes(k)); if (es.length === 1 && es[0].name.toLowerCase().startsWith(k)) { who.add(es[0].id); q = e.target.value = ''; dirty = true; pick(); } else addTyped(); };
  $('#mp').onclick = e => { const b = e.target.closest('[data-who]'); if (!b) return; dirty = true; const k = b.dataset.who; if (k === '+') { addTyped(); return $('#mw').focus(); } who.has(k) ? who.delete(k) : who.add(k); if (q) { q = $('#mw').value = ''; pick(); $('#mw').focus(); } else { b.setAttribute('aria-pressed', who.has(k)); $('#mc').textContent = plural(who.size, 'person', 'people') + ' picked'; } };
  pick();
}
const strength = id => { const e = G.get(u.meId, id); return e ? e.strength : -1; };
function tieForm({ id, a, b }) {
  const t = id ? u.ties[id] : { a: a || u.meId, b: b || (a && a !== u.meId ? u.meId : ''), type: 'family', close: 2 };
  dialog(`<form>${dhead(id ? 'Edit link' : 'Add a standing link')}<p class="mute">For ties that do not depend on meeting up, such as family, housemates or colleagues.</p><div class="two"><div><label for="ta">Between</label><select id="ta" name="a" required>${peopleOpts(t.a, 'Choose…')}</select></div><div><label for="tb">And</label><select id="tb" name="b" required>${peopleOpts(t.b, 'Choose…')}</select></div></div><div class="two"><div><label for="tt">Kind</label><select id="tt" name="type">${typeOpts(t.type)}</select></div><div><label for="tc">How close</label><select id="tc" name="close">${closeOpts(t.close)}</select></div></div><div class="two"><div><label for="tl">In your words <span class="mute">(optional)</span></label><input id="tl" name="label" maxlength="80" placeholder="Sisters" value="${esc(t.label)}"></div><div><label for="ts">Since <span class="mute">(optional)</span></label><input id="ts" name="since" type="date" value="${t.since || ''}"></div></div>${foot(id ? 'Save' : 'Add link', id ? 'deltie' : '')}</form>`, f => {
    if (f.a === f.b) return err('Pick two different people.'); shut(true); change(id ? 'Saved' : 'Link added', u => { const k = C.put(u, 'ties', { ...(id ? { id } : {}), a: f.a, b: f.b, type: f.type, close: +f.close, label: f.label.trim(), since: f.since }); if (!f.since) delete u.ties[k].since; });
  });
  dlg.dataset.id = id || '';
}
function menu() {
  const others = S.list.filter(x => x.id !== u.id);
  dialog(`<div class="dbody">${dhead(esc(u.name))}${S.demo ? '<p>This is the example. Changes here are not saved.</p><button class="btn main" data-do="leave">Start my own map</button>' : `
<div class="row wrap"><button class="btn main" data-do="share">Share this map</button><button class="btn" data-do="backup">Download backup</button><button class="btn" data-do="file">Open a file</button></div>
<form data-form="settings" style="padding:0"><div class="two"><div><label for="un">Map name</label><input id="un" name="name" required maxlength="80" value="${esc(u.name)}"></div><div><label for="uf">Closeness fades</label><select id="uf" name="fade">${Object.keys(C.FADES).map(k => `<option value="${k}"${u.fade === k ? ' selected' : ''}>${C.FADES[k].label}</option>`).join('')}</select></div></div><div><button class="btn">Save settings</button></div></form>
<section><h3>Your maps</h3><div class="neg">${S.list.map(x => `<button class="li" data-do="switch" data-id="${x.id}"${x.id === u.id ? ' aria-current="true"' : ''}><span class="grow"><b>${esc(x.name)}</b><small>${plural(Object.keys(x.people).length, 'person', 'people')}, ${plural(Object.keys(x.moments).length, 'moment')}</small></span>${x.id === u.id ? '<span class="mute sm">Open</span>' : ''}</button>`).join('')}</div>
<div class="row wrap"><button class="btn" data-do="newmap">New map</button><button class="btn text red" data-do="delmap">Delete ${esc(u.name)}</button></div></section>`}
<section class="stack"><h3>How closeness works</h3><p class="mute">Every moment you share adds to a link. Small gatherings count for more than big ones, and moments count for less as time passes. Standing links, such as family, do not fade.</p><p class="mute">Your maps are kept in this browser only. Clearing its data deletes them, so download a backup now and then.</p></section>
<div class="row wrap">${S.demo ? '' : `<button class="btn text" data-do="undo"${undo.length ? '' : ' disabled'}>Undo last change</button><button class="btn text" data-do="demo">See the example</button>`}<button class="btn text" data-do="png">Save map as picture</button></div></div>`);
}
function shareForm() {
  dialog(`<form>${dhead('Share ' + esc(u.name))}<p>The link holds a copy of the names, links and moments themselves. Nothing is uploaded, but anyone who has the link can read them.</p><label class="check"><input type="checkbox" name="notes">Include private notes</label><p class="mute sm">If they add to it, ask them to share it back. Opening their link adds their changes to your map.</p><p class="err" role="alert"></p><div class="foot"><button type="button" class="btn" data-do="sharefile">Send as a file, with photos</button><button class="btn main">Copy link</button></div></form>`, async f => {
    const s = C.forSharing(u, { notes: !!f.notes }); delete s.meId; const link = location.origin + location.pathname + '#share=' + await C.pack(s); if (link.length > 30000) return err('This map is too big for a link. Send it as a file.');
    try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: u.name + ' on Nexus', url: link }); else { await navigator.clipboard.writeText(link); } shut(true); toast('Link ready to send'); } catch (e) { if (e.name === 'AbortError') return; const i = document.createElement('input'); i.value = link; i.readOnly = true; i.setAttribute('aria-label', 'Share link'); dlg.querySelector('.err').replaceChildren('Copy this link:', i); i.select(); }
  });
}
const save = (name, data, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); };
const slug = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'map';
function pickFile() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { const f = i.files[0]; if (!f) return; try { if (f.size > 6e7) throw Error('That file is too big.'); const o = JSON.parse(await f.text()); await receive(Array.isArray(o.list) ? o.list : [o]); } catch (e) { toast(e instanceof SyntaxError ? 'That is not a Nexus file.' : e.message); } }; i.click(); }
async function receive(raw) {
  const xs = raw.map(C.clean); if (!xs.length) throw Error('That file has no maps in it.'); if (S.demo) endDemo();
  if (xs.length > 1 || (xs[0].meId && !C.own(byId(), xs[0].id))) { let last; for (const x of xs) last = await take(x) || last; if (last) enter(last); return toast(xs.length > 1 ? plural(xs.length, 'map') + ' opened' : xs[0].name + ' opened'); }
  const x = xs[0], mine = byId()[x.id], sum = `${plural(Object.keys(x.people).length, 'person', 'people')} and ${plural(Object.keys(x.moments).length, 'moment')}`;
  if (mine) return dialog(`<form>${dhead('Update ' + esc(mine.name))}<p>You already have this map. This copy has ${sum}. Anything newer in it is added to yours, and things deleted from it are removed.</p>${foot('Update my map')}</form>`, () => { shut(true); if (!u || u.id !== mine.id) enter(mine); const m = C.merge(u, x), t = m.n.added + m.n.changed + m.n.removed; if (!t) return toast('Nothing new in that copy'); change(`${m.n.added} added, ${m.n.changed} changed, ${m.n.removed} removed`, () => { u = m.u; }); });
  dialog(`<form>${dhead('Open ' + esc(x.name))}<p>Someone shared a map with ${sum}.</p><div><label for="who">Which one is you?</label><select id="who" name="who"><option value="">I am not on it yet</option>${Object.values(x.people).sort((a, b) => a.name.localeCompare(b.name)).map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div><div id="whon"><label for="wn">Your name</label><input id="wn" name="name" maxlength="80"></div>${foot('Open map')}</form>`, async f => { if (!f.who && !f.name.trim()) return err('Enter your name.'); x.meId = f.who || C.put(x, 'people', { name: f.name.trim() }); shut(true); enter(await take(x)); toast(x.name + ' opened'); });
  $('#who').onchange = e => { $('#whon').hidden = !!e.target.value; };
}
const byId = () => Object.fromEntries(S.list.map(x => [x.id, x]));
async function take(x) { const mine = C.own(byId(), x.id); if (mine) x = C.merge(mine, x).u; if (!x.meId) x.meId = C.put(x, 'people', { name: 'Me' }); S.list = S.list.filter(y => y.id !== x.id).concat(x); try { await Store.save(x); } catch { S.broken = true; toast('This browser could not save. Download a backup from the menu.'); } return x; }
function enter(x) { S.hello = S.demo = false; use(x); render(); }
function demo(hi) { S.demo = !hi; S.hello = !!hi; use(C.example()); render(); }
function endDemo() { S.demo = false; const x = S.list.find(y => y.id === localLast()) || S.list[0]; if (x) enter(x); else demo(true); }
const localLast = () => { try { return localStorage.nexusLast; } catch { return ''; } };
function newMap() { dialog(`<form>${dhead('New map')}<div><label for="nn">Map name</label><input id="nn" name="name" required maxlength="80" autofocus placeholder="Book club"></div><div><label for="nm">Your name on it</label><input id="nm" name="me" required maxlength="80" value="${esc(nm(u.meId))}"></div>${foot('Create map')}</form>`, async f => { if (!f.name.trim() || !f.me.trim()) return err('Fill in both names.'); shut(true); enter(await take(C.newUniverse(f.name.trim(), f.me.trim()))); }); }
async function delMap() { if (!confirm(`Delete ${u.name} and everything in it from this device? This cannot be undone unless you have a backup.`)) return; const id = u.id; S.list = S.list.filter(x => x.id !== id); shut(true); try { await Store.remove(id); } catch { } if (S.list.length) enter(S.list[0]); else demo(true); toast('Map deleted'); }

/* Actions */
const ACT = {
  menu, share: shareForm, people: pasteForm, person: d => personForm(d.id), undo: () => { shut(true); undoLast(); }, file: () => { if (dlg.open) shut(true); pickFile(); }, newmap: newMap, delmap: delMap,
  moment: d => { if (Object.keys(u.people).length < 2 && !d.id) S.panel = null; momentForm({ id: d.id, again: d.again, withIds: (d.with || '').split(',') }); }, tie: d => tieForm(d), dclose: () => shut(),
  show: d => { S.route = null; open({ kind: 'person', id: d.id }); }, pair: d => { S.route = null; open({ kind: 'pair', a: d.a, b: d.b }); }, showm: d => { S.route = null; open({ kind: 'moment', id: d.id }); }, close: () => open(null), all: () => { S.panel.all = true; render(); }, more: () => { S.more += 100; $('#mlist').innerHTML = momentRows(); },
  type: d => { S.type = S.type === d.t ? null : d.t; render(); $(`[data-t=${d.t}]`).focus(); }, play: togglePlay, zin: () => sky.zoomBy(1.3), zout: () => sky.zoomBy(1 / 1.3), zfit: () => sky.reset(),
  seat: d => { S.centre = d.id; S.route = null; order = C.circles(G, S.centre).flat(); if (innerWidth <= 820 || d.id === u.meId) S.panel = null; go('map'); }, unroute: () => { S.route = null; render(); }, route: () => { S.route = C.path(G, S.from, S.to); S.panel = S.type = S.at = null; go('map'); },
  delperson: () => { const id = dlg.dataset.id, n = nm(id); shut(true); S.panel = null; change(`${n} deleted`, u => C.del(u, 'people', id)); }, delmoment: () => { const id = dlg.dataset.id; shut(true); S.panel = null; change('Moment deleted', u => C.del(u, 'moments', id)); }, deltie: () => { const id = dlg.dataset.id; shut(true); change('Link deleted', u => C.del(u, 'ties', id)); },
  switch: d => { shut(true); enter(S.list.find(x => x.id === d.id)); }, demo: () => { if (dlg.open) shut(true); demo(); go('map'); }, leave: () => { if (dlg.open) shut(true); endDemo(); },
  backup: () => { save(`nexus-backup-${C.today()}.json`, JSON.stringify({ nexus: 1, list: S.list }), 'application/json'); toast('Backup downloaded'); }, sharefile: () => { const s = C.forSharing(u, { photos: true, notes: dlg.querySelector('[name=notes]').checked }); delete s.meId; save(slug(u.name) + '.nexus.json', JSON.stringify(s), 'application/json'); shut(true); toast('File downloaded, ready to send'); },
  png: () => { shut(true); go('map'); setTimeout(() => { const a = document.createElement('a'); a.href = sky.png(); a.download = slug(u.name) + '.png'; a.click(); }, 900); }
};
const go = t => { if (location.hash === '#' + t) { S.tab = t; render(); } else location.hash = t; };
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) ACT[b.dataset.do]({ ...b.dataset }); });
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), k = e.target.dataset.form;
  if (k === 'start') { const n = f.name.trim(); if (!n) return; enter(await take(C.newUniverse('My people', n))); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); pasteForm(); }
  else if (k === 'settings') { if (!f.name.trim()) return; shut(true); change('Saved', u => { u.name = f.name.trim(); u.fade = f.fade; u.t = Date.now(); }); }
  else if (onSubmit) onSubmit(f);
});
main.addEventListener('input', e => { const t = e.target, v = t.value; ({ pq: () => { S.q = v; $('#plist').innerHTML = peopleRows(); }, psort: () => { S.sort = v; $('#plist').innerHTML = peopleRows(); }, mq: () => { S.mq = v; $('#mlist').innerHTML = momentRows(); }, mt: () => { S.mtype = v; $('#mlist').innerHTML = momentRows(); }, rfrom: () => { S.from = v; $('#route').innerHTML = routeUI(); }, rto: () => { S.to = v; $('#route').innerHTML = routeUI(); }, when: () => { stop(); S.at = +v >= C.num(C.today()) ? null : C.fromNum(+v); timeUI(); paint(); } }[t.id] || (() => {}))(); });
document.addEventListener('keydown', e => { if (dlg.open || S.hello) return; if (e.key === 'Escape') { if (S.route) { S.route = null; render(); } else if (S.panel) open(null); } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'z' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); undoLast(); } });
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (S.tab === 'map' && u) paint(); }, 100); });
async function hash() {
  const h = location.hash.slice(1);
  if (h.startsWith('share=')) { history.replaceState(null, '', location.pathname); S.tab = 'map'; render(); try { await receive([await C.unpack(h.slice(6))]); } catch { toast('This share link is damaged. Ask for it again.'); } return; }
  if (h && !TABS[h]) return; const t = TABS[h] ? h : 'map'; if (t !== S.tab) { stop(); if (innerWidth <= 820 && S.panel) S.panel = null; } S.tab = S.hello ? 'map' : t; if (u) render();
}
addEventListener('hashchange', hash);
Store.onOther(async () => { if (S.demo) { try { S.list = (await Store.all()).map(C.clean); } catch { } return; } try { S.list = (await Store.all()).map(C.clean); } catch { return; } if (S.hello) { if (S.list.length) enter(S.list[0]); return; } const x = S.list.find(y => y.id === S.id); if (!x) { if (dlg.open) shut(true); return S.list.length ? enter(S.list[0]) : demo(true); } u = x; undo = []; swap(); render(); });

(async () => {
  try { await Store.open(); for (const x of await Store.all()) try { const c = C.clean(x); if (!c.meId) c.meId = C.put(c, 'people', { name: 'Me' }); S.list.push(c); } catch { } } catch { S.broken = true; }
  if (new URLSearchParams(location.search).has('demo')) demo(); else if (S.list.length) enter(S.list.find(x => x.id === localLast()) || S.list[0]); else demo(true);
  await hash(); if (S.broken) toast('This browser is blocking storage, so changes will be lost when you close it.');
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
