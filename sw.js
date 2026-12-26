const version='trip-shell-004';
const assets=['./','index.html','style.css','app.js?v=004','manifest.webmanifest','192.png','512.png'].map(p=>new URL(p,self.registration.scope).href);
self.oninstall=e=>e.waitUntil(caches.open(version).then(c=>c.addAll(assets.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting()));
self.onactivate=e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('trip-shell-')&&k!==version).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
self.onfetch=e=>{
 if(e.request.method==='GET'&&assets.includes(e.request.url))
 e.respondWith(caches.open(version).then(async c=>(await c.match(e.request))||fetch(e.request)));
};


