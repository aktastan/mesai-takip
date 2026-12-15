// Mesai Takip – servis çalışanı: çevrimdışı açılma + bildirim butonları
const CACHE = 'mesai-v1.4.1';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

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

self.addEventListener('notificationclick', e => {
  const n = e.notification;
  if (n.tag === 'mesai-test' && e.action){
    n.close();
    const name = e.action === 'a' ? '☕ Molaya çık' : '🏢 Ofise girdim';
    e.waitUntil(self.registration.showNotification('Mesai Takip · Test ✓', {
      body: `"${name}" butonu çalıştı. Uygulama açılmadan bu bildirim geldiyse test başarılı.`,
      tag: 'mesai-test-ok', icon: 'icon-192.png', badge: 'icon-192.png'
    }));
    return;
  }
  n.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
