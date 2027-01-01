const cacheName='takabook-SHELL_VERSION'
const shell=['/','/app.js','/app.css','/pdf-lib.min.js','/geist-latin.woff2','/app.webmanifest','/icon-180.png','/icon-192.png','/icon-512.png','/maskable.png']
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  await Promise.all(shell.map(async path=>{
    const r=await fetch(path,{credentials:'same-origin',cache:'reload',redirect:'error'})
    if(!r.ok||(path!=='/'&&r.headers.get('content-type')?.includes('text/html')))throw Error('Shell unavailable')
    await cache.put(path,r)
  }))
  // Make the complete updated shell available on the next reload, even with other tabs open.
  await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const keys=await caches.keys()
  await Promise.all(keys.filter(k=>k.startsWith('takabook-')&&k!==cacheName).map(k=>caches.delete(k)))
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url)
  if(e.request.method!=='GET'||u.origin!==location.origin||!shell.includes(u.pathname))return
  if(e.request.mode==='navigate'&&u.pathname==='/'){
    e.respondWith(fetch(e.request).catch(async()=> (await caches.open(cacheName)).match('/')))
  }else if(u.pathname!=='/'){
    e.respondWith((async()=> (await (await caches.open(cacheName)).match(u.pathname))||fetch(e.request))())
  }
})
