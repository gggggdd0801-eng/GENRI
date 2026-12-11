'use strict';
const CACHE = 'genri-shell-v0.2';
const SCOPE = self.registration.scope;
const abs = path => new URL(path,SCOPE).href;
const HOME = abs('./');
const INDEX = abs('./index.html');
const assets = ['./app-v02.css','./app-v02.js','./store-v02.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'].map(abs);
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await cache.addAll([HOME,INDEX,...assets].map(url=>new Request(url,{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request, url=new URL(req.url);
  if(req.method!=='GET'||!url.href.startsWith(SCOPE))return;
  url.search='';url.hash='';
  const href=url.href, nav=req.mode==='navigate'&&(href===HOME||href===INDEX);
  if(!nav&&!assets.includes(href))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    if(!nav) return (await cache.match(href))||fetch(req);
    try{
      const res=await fetch(new Request(req,{cache:'no-store'}));
      if(res.ok){try{await cache.put(href,res.clone());}catch{}return res;}
      return (await cache.match(href))||res;
    }catch(error){
      const cached=(await cache.match(href))||(await cache.match(INDEX));
      if(cached)return cached;
      throw error;
    }
  })());
});
