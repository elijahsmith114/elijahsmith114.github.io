// Keeps records on this device (IndexedDB) and, if a team is connected, shares changes through the sync Worker.
(function (root) {
'use strict';
const C = root.Core, db = {}, dirty = new Set(); C.TABLES.forEach(t => db[t] = {});
let idb = null, memory = false, lastTs = 0, timer = 0, busy = false, again = false, listen = () => {}, saveFailed = false;
const chan = 'BroadcastChannel' in root ? new BroadcastChannel('flowops') : null;
const local = { get(k) { try { return JSON.parse(localStorage.getItem('flowops-' + k)); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem('flowops-' + k) : localStorage.setItem('flowops-' + k, JSON.stringify(v)); } catch (e) {} } };
const state = { status: 'off', msg: '' };
const now = () => (lastTs = Math.max(Date.now(), lastTs + 1));
const newId = () => Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');

function open() {
  return new Promise(res => {
    let r; try { r = indexedDB.open('flowops', 1); } catch (e) { return res(null); }
    r.onupgradeneeded = () => { r.result.createObjectStore('rec'); r.result.createObjectStore('dirty'); };
    r.onsuccess = () => res(r.result); r.onerror = r.onblocked = () => res(null);
  });
}
// The database saves in the background, so closing the app at that instant could lose the last change.
// Until it confirms, a copy sits in localStorage, which is written at once. The next start replays it.
const WAL = 'flowops-wal-' + newId(), wal = new Map();
function journal() { try { if (wal.size) localStorage.setItem(WAL, JSON.stringify([...wal])); else localStorage.removeItem(WAL); } catch (e) { try { localStorage.removeItem(WAL); } catch (x) {} } }
function write(keys, makeDirty) {
  if (!idb) return;
  const mine = keys.map(k => { const [t, id] = split(k); return [k, db[t][id]]; }); if (makeDirty) { mine.forEach(([k, v]) => wal.set(k, v)); journal(); }
  try {
    const tx = idb.transaction(['rec', 'dirty'], 'readwrite');
    for (const k of keys) { const [t, id] = split(k); tx.objectStore('rec').put(db[t][id], k); if (makeDirty) tx.objectStore('dirty').put(1, k); }
    tx.oncomplete = () => { saveFailed = false; if (makeDirty) { mine.forEach(([k, v]) => { if (wal.get(k) === v) wal.delete(k); }); journal(); } if (chan) chan.postMessage(keys); };
    tx.onerror = tx.onabort = () => { saveFailed = true; listen(); };
  } catch (e) { saveFailed = true; }
}
const split = k => { const i = k.indexOf('/'); return [k.slice(0, i), k.slice(i + 1)]; };
async function load(demo) {
  memory = !!demo;
  if (demo) { const d = root.Content.demo(C.iso(new Date()), C); C.TABLES.forEach(t => db[t] = d[t]); return; }
  idb = await open(); if (!idb) return;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  await new Promise(res => {
    const tx = idb.transaction(['rec', 'dirty']);
    tx.objectStore('rec').openCursor().onsuccess = e => { const c = e.target.result; if (!c) return; const [t, id] = split(c.key); if (db[t]) db[t][id] = c.value; c.continue(); };
    tx.objectStore('dirty').getAllKeys().onsuccess = e => e.target.result.forEach(k => dirty.add(k));
    tx.oncomplete = res; tx.onerror = res;
  });
  let olds = []; try { olds = Object.keys(localStorage).filter(k => k.startsWith('flowops-wal-')); } catch (e) {}
  for (const w of olds) {
    const keys = []; try { for (const [k, v] of JSON.parse(localStorage.getItem(w)) || []) { const [t, id] = split(k); if (!db[t] || !v || v.id !== id || !v._t) continue; db[t][id] = C.merge(db[t][id], v); keys.push(k); dirty.add(k); } } catch (e) {}
    if (keys.length) write(keys, true); try { localStorage.removeItem(w); } catch (e) {}
  }
}
if (chan) chan.onmessage = e => { // another tab saved something
  if (memory || !idb) return; const tx = idb.transaction('rec');
  e.data.forEach(k => { const [t, id] = split(k); tx.objectStore('rec').get(k).onsuccess = ev => { if (db[t] && ev.target.result) db[t][id] = C.merge(db[t][id], ev.target.result); }; });
  tx.oncomplete = () => listen();
};
// Change some fields of one record. Pass id null to create.
function put(t, id, fields) { return putAll([[t, id, fields]])[0]; }
function putAll(list, ts) {
  const keys = [], ids = []; state.writes = (state.writes || 0) + 1;
  for (let [t, id, f] of list) { id = id || newId(); db[t][id] = C.patch(db[t][id], id, f, ts || now()); const k = t + '/' + id; keys.push(k); dirty.add(k); ids.push(id); }
  write(keys, true); listen(); kick(); return ids;
}
const del = (t, id) => put(t, id, { _del: true });
// Starter content is stamped "very old", so it never overwrites anything a person typed.
const seed = list => putAll(list, 1);

function exportAll() { const o = { app: 'flowops', version: 1, saved: new Date().toISOString(), data: {} }; C.TABLES.forEach(t => o.data[t] = Object.values(db[t])); return o; }
function importAll(o) {
  if (!o || o.app !== 'flowops' || !o.data) throw new Error('This is not a FlowOps file.');
  const keys = [];
  for (const t of C.TABLES) for (const r of o.data[t] || []) {
    if (!r || typeof r.id !== 'string' || !r._t || typeof r._t !== 'object') continue;
    db[t][r.id] = C.merge(db[t][r.id], r); const k = t + '/' + r.id; keys.push(k); dirty.add(k);
  }
  write(keys, true); listen(); kick(); return keys.length;
}
async function wipe() { wal.clear(); journal(); C.TABLES.forEach(t => db[t] = {}); dirty.clear(); local.set('since', null); if (idb) await new Promise(r => { const tx = idb.transaction(['rec', 'dirty'], 'readwrite'); tx.objectStore('rec').clear(); tx.objectStore('dirty').clear(); tx.oncomplete = tx.onerror = r; }); }

/* ---------- sharing ---------- */
function kick(ms = 1200) { if (memory || !local.get('team')) return; clearTimeout(timer); timer = setTimeout(sync, ms); }
// Puts back what the team did not accept, because this person's role does not allow it.
function undoDenied(list, sent) {
  if (!list || !list.length || !idb) return false; const tx = idb.transaction(['rec', 'dirty'], 'readwrite');
  for (const [k, r] of list) { const [t, id] = split(k); if (!db[t]) continue; if (sent && db[t][id] !== sent[k]) continue; if (r) { db[t][id] = r; tx.objectStore('rec').put(r, k); } else { delete db[t][id]; tx.objectStore('rec').delete(k); } dirty.delete(k); tx.objectStore('dirty').delete(k); }
  state.denied = (state.denied || 0) + list.length; return true;
}
// Removes from this device what this person's role may not see.
function forget(lv) {
  const tx = idb && idb.transaction(['rec', 'dirty'], 'readwrite');
  for (const t of C.TABLES) if (!C.canSeeTable(lv, t)) for (const id of Object.keys(db[t])) { const k = t + '/' + id; delete db[t][id]; dirty.delete(k); if (tx) { tx.objectStore('rec').delete(k); tx.objectStore('dirty').delete(k); } }
  const c = db.settings.company; if (c && !lv.books) { const o = { ...c, _t: { ...c._t } }; C.BOOKS_ONLY.forEach(f => { delete o[f]; delete o._t[f]; }); db.settings.company = o; if (tx) tx.objectStore('rec').put(o, 'settings/company'); }
}
async function sync() {
  const team = local.get('team'); if (memory || !team) { state.status = 'off'; return; }
  if (busy) { again = true; return; } busy = true; const was = state.status; let changed = false;
  try {
    for (let i = 0; i < 200; i++) {
      const keys = [], sent = {}; let size = 0;
      for (const k of dirty) { const [t, id] = split(k), r = db[t][id]; if (!r) { dirty.delete(k); continue; } const n = JSON.stringify(r).length; if (keys.length && size + n > 6e5) break; keys.push(k); sent[k] = r; size += n; if (keys.length >= 200) break; }
      const res = await fetch(team.url.replace(/\/+$/, '') + '/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + team.code }, body: JSON.stringify({ since: local.get('since') || 0, changes: keys.map(k => [k, sent[k]]) }) });
      if (res.status === 401) throw new Error((await res.json().catch(() => ({}))).error || 'The team code is not right.');
      if (!res.ok) throw new Error('The sync service answered with an error (' + res.status + ').');
      const out = await res.json(), got = [];
      // The team's answer about who this is and what they may see. When that changes, start over from the beginning.
      state.who = out.who || ''; if (out.who && local.get('me') !== out.who) { local.set('me', out.who); changed = true; }
      if (out.may != null && out.may !== (local.get('may') || '')) { local.set('may', out.may || null); local.set('since', null); if (out.may) forget(JSON.parse(out.may)); changed = true; again = true; for (const k of keys) { if (db[split(k)[0]][split(k)[1]] === sent[k]) dirty.delete(k); } if (idb && keys.length) { const tx = idb.transaction('dirty', 'readwrite'); keys.forEach(k => { if (!dirty.has(k)) tx.objectStore('dirty').delete(k); }); } undoDenied(out.denied); break; }
      for (const [k, r] of out.rows) { const [t, id] = split(k); if (!db[t] || !r || r.id !== id) continue; db[t][id] = C.merge(db[t][id], r); got.push(k); }
      if (undoDenied(out.denied, sent)) changed = true;
      if (got.length) { write(got); changed = true; }
      const clean = keys.filter(k => { const [t, id] = split(k); return db[t][id] === sent[k] || got.includes(k) && same(db[t][id], sent[k]); });
      clean.forEach(k => dirty.delete(k));
      if (idb && clean.length) { const tx = idb.transaction('dirty', 'readwrite'); clean.forEach(k => tx.objectStore('dirty').delete(k)); }
      local.set('since', out.since);
      if (!out.more && !(dirty.size && clean.length)) break;
    }
    state.status = 'ok'; state.msg = '';
  } catch (e) { state.status = navigator.onLine === false ? 'offline' : 'error'; state.msg = e instanceof TypeError ? 'Could not reach the sync service.' : e.message; }
  busy = false; if (changed || was !== state.status) listen(); if (again) { again = false; kick(300); }
}
const same = (a, b) => { const x = a._t || {}, y = b._t || {}; return Object.keys(x).every(k => x[k] <= (y[k] || 0)); };
setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 20000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
addEventListener('online', () => sync());

root.Store = { db, async team(path, body) { const t = local.get('team'), r = await fetch(t.url.replace(/\/+$/, '') + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t.code }, body: JSON.stringify(body || {}) }), o = await r.json(); if (!r.ok) throw new Error(o.error || 'That did not work.'); return o; }, load, put, putAll, seed, del, newId, exportAll, importAll, wipe, sync, state, local, onChange: f => listen = f, get demo() { return memory; }, isPending: k => dirty.has(k), get pending() { return dirty.size; }, get noDisk() { return !memory && (!idb || saveFailed); } };
})(self);
