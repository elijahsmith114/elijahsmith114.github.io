// Sawhorse offline support: network first so updates show up, saved copy when there is no signal.
const C='sawhorse-v5',FILES=['./','index.html','app.css','catalog.js','core.js','draw.js','store.js','report.js','app.js','scene.js','vendor/three.module.min.js','vendor/three.core.min.js','vendor/OrbitControls.js','manifest.webmanifest','icon.svg','icon-180.png','icon-192.png','icon-512.png','barlow-400.woff2','barlow-600.woff2','barlow-cond-600.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('sawhorse-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 e.respondWith(fetch(r).then(res=>{if(res.ok&&res.status===200){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||(r.mode==='navigate'?caches.match('index.html'):Response.error()))))});
