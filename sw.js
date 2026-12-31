const CACHE='my-schedule-shell-v13';
const ASSETS=['./','./index.html','./404.html','./student-kautsar.webp','./student-kuni.webp','./style.css','./app.js','./core.js','./session.js','./sync.js','./xlsx.js','./import.js','./Schedule_Import_Template.xlsx','./Schedule_Import_Template.csv','./config.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-maskable-512.png','./logo.svg','./VK_Logo_Transparent.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('my-schedule-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 const allowed=ASSETS.some(p=>new URL(p,self.location.href).pathname===u.pathname);
 if(e.request.mode==='navigate'&&!allowed){e.respondWith(fetch(e.request).catch(()=>caches.match('./404.html')));return}
 if(allowed)e.respondWith(fetch(e.request).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||(e.request.mode==='navigate'?caches.match('./index.html'):Response.error()))));
});
