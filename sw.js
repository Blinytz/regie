// Hors connexion : réseau d'abord, copie en cache sinon. Les données viennent de Supabase
// et sont gérées par js/donnees.js, pas ici.
const CACHE = 'regie-14';
const COQUILLE = ['./', './index.html', './manifest.json', './css/style.css', './js/app.js', './js/serveur.js', './js/photos.js', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(COQUILLE.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('regie-') && x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(new Request(e.request.url, { cache: 'no-cache' })).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); } return r; })
    .catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || caches.match('./index.html')));
});
self.addEventListener('push', (e) => { let d = {}; try { d = e.data.json(); } catch {} e.waitUntil(self.registration.showNotification(d.titre || 'Studio', { body: d.texte || '', tag: d.tag, icon: 'icons/icon-192.png', data: { url: d.url } })); });
self.addEventListener('notificationclick', (e) => { e.notification.close(); const u = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => { const c = l.find((x) => x.url.startsWith(self.registration.scope)); return c ? c.navigate(u).then((x) => (x || c).focus()) : clients.openWindow(u); })); });
