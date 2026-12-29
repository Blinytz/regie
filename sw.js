// Hors connexion : réseau d'abord, copie en cache sinon. Les données viennent de Supabase
// et sont gérées par js/donnees.js, pas ici.
const CACHE = 'regie-1';
const COQUILLE = ['./', './index.html', './manifest.json', './css/style.css', './js/app.js', './js/serveur.js', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(COQUILLE.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('regie-') && x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(new Request(e.request.url, { cache: 'no-cache' })).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); } return r; })
    .catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || caches.match('./index.html')));
});
