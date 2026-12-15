// Mesai Takip – servis çalışanı: çevrimdışı açılma + bildirim çubuğu butonları
importScripts('core.js');

const CACHE = 'mesai-v1.5';
const FILES = ['./', './index.html', './core.js', './game.js', './words.js', './config.js', './manifest.webmanifest',
               './icon-192.png', './icon-512.png', './icon-maskable-512.png', './badge-96.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Önce internetten güncel sürümü dene; 3 sn içinde cevap gelmezse (ağ engelli/yavaş) kayıtlı kopyayı aç
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cached = await caches.match(e.request, { ignoreSearch: true }) ||
      (e.request.mode === 'navigate' ? await caches.match('./index.html') : undefined);
    const net = fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    });
    if (!cached) return net;
    const timeout = new Promise(res => setTimeout(() => res(cached), 3000));
    return Promise.race([net.catch(() => cached), timeout]);
  })());
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function flash(text){
  await self.registration.showNotification(text, { tag:'mesai-flash', silent:true, icon:'icon-192.png', badge:'badge-96.png' });
  await sleep(4000);
  (await self.registration.getNotifications({ tag:'mesai-flash' })).forEach(n => n.close());
}
async function tellPages(){
  const cs = await self.clients.matchAll({ type:'window', includeUncontrolled:true });
  cs.forEach(c => c.postMessage({ type:'state' }));
}
async function openApp(){
  const cs = await self.clients.matchAll({ type:'window', includeUncontrolled:true });
  for (const c of cs) if ('focus' in c) return c.focus();
  return self.clients.openWindow('./');
}

async function handleAction(action){
  let S = MT.normalize(await MT.idbGet('state'));
  const now = Date.now();
  MT.rollover(S, now);
  if (action === 'end' && !MT.afterEnd(S, now)){
    const R = MT.rules(S.today.date);
    await MT.showStatus(self.registration, S);
    return flash(`Günü bitirme saati ${MT.pad(R.endH)}:00. Erken çıkış için uygulamadaki menüyü kullan.`);
  }
  const done = MT.applyAction(S, action, now);
  S.updatedAt = Date.now();
  await MT.idbSet('state', S);
  await MT.showStatus(self.registration, S);
  await tellPages();
  if (!done) return;
}

self.addEventListener('notificationclick', e => {
  const n = e.notification;
  if (n.tag === 'mesai-status' && e.action){
    e.waitUntil(handleAction(e.action).catch(() => openApp()));
    return;
  }
  n.close();
  e.waitUntil(openApp());
});
