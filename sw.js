// Pulso: abre na hora pelo cache e atualiza em segundo plano. Troque a versão a cada atualização.
const V='pulso-v46',FILES=['./','./index.html','./manifest.json','./icon-180.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!=='GET'||u.origin!==location.origin)return;
  if(u.search&&r.mode!=='navigate')return; // ?v= da checagem de versão: sempre rede, sem guardar
  const nav=r.mode==='navigate',key=nav?'./index.html':r;
  e.respondWith(caches.open(V).then(async c=>{const hit=await c.match(key,{ignoreSearch:nav});
    const net=fetch(nav?'./index.html':r).then(x=>{if(x.ok){c.put(key,x.clone());if(nav)c.put('./',x.clone())}return x});
    if(hit){e.waitUntil(net.catch(()=>{}));return hit}
    return net.catch(()=>c.match('./index.html'))}))});
