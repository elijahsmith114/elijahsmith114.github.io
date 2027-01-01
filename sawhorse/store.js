// Saves each project in this browser (IndexedDB), and tells other open tabs when something changed.
(function () {
'use strict';
let db = null; const chan = 'BroadcastChannel' in window ? new BroadcastChannel('sawhorse') : null;
const done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const write = f => new Promise((ok, no) => { if (!db) return no(Error('no storage')); const t = db.transaction('p', 'readwrite'); f(t.objectStore('p')); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
let queue = Promise.resolve(); const line = f => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
window.Store = {
  async open() { const r = indexedDB.open('sawhorse', 1); r.onupgradeneeded = () => r.result.createObjectStore('p', { keyPath: 'id' }); db = await done(r); db.onversionchange = () => db.close(); },
  all: () => db ? done(db.transaction('p').objectStore('p').getAll()) : Promise.resolve([]),
  save(u) { const copy = JSON.parse(JSON.stringify(u)); return line(() => write(s => s.put(copy))).then(() => { if (chan) chan.postMessage(1); }); },
  remove: id => line(() => write(s => s.delete(id))).then(() => { if (chan) chan.postMessage(1); }),
  onOther(f) { if (chan) chan.onmessage = f; }
};
})();
