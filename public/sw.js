// Network-only: never cache login responses, client reports, API data or app HTML.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  if(event.request.mode!=='navigate'||new URL(event.request.url).origin!==self.location.origin)return;
  event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NB Dashboard Ronaldo</title><body style="font:16px system-ui;background:#f4f7ff;color:#24436c;padding:48px"><h1>You are offline</h1><p>Connect to the internet to load your live dashboard.</p><button onclick="location.reload()">Retry</button></body></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
