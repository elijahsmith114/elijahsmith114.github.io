// Kinfold offline support: always try the network first so updates show up, fall back to the saved copy when offline.
const C='kinfold-v29',FILES=['./','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 e.respondWith(fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r).then(m=>m||caches.match('index.html'))))});

// Phone notifications sent by the family's Kinfold Worker.
self.addEventListener('push',e=>{let m={};try{m=e.data?e.data.json():{}}catch(x){m={title:'Kinfold',body:e.data?e.data.text():''}}
 e.waitUntil(self.registration.showNotification(m.title||'Kinfold',{body:m.body||'',tag:m.tag||undefined,renotify:!!m.tag,data:m.data||{},icon:'icon-192.png',badge:'icon-192.png'}))});

// Tapping a notification opens Kinfold with the reminder window for that item.
self.addEventListener('notificationclick',e=>{e.notification.close();const rem=e.notification.data||{};
 e.waitUntil((async()=>{const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const c=all.find(w=>new URL(w.url).pathname.startsWith(new URL(self.registration.scope).pathname));
  if(c){try{await c.focus()}catch(x){}c.postMessage({kinfold:'open',rem});return}
  await self.clients.openWindow(self.registration.scope+'?rem='+encodeURIComponent(JSON.stringify(rem)))})())});
