// Network first, so updates arrive on the next open. The saved copy is used offline or when the network is slow.
const CACHE = 'expense-tracker-28';
const FILES = ['./', 'theme.js', 'colors.css', 'styles.css', 'app.js', 'logic.js', 'db.js', 'dashboard.js', 'icons.js', 'roll.js', 'sync.js', 'update.js', 'version.js', 'manifest.json', 'google/Code.gs', 'icons/coin-192.png'];

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('expense-tracker-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  // The update check and the update itself must reach the network, never a saved copy.
  if (['no-store', 'reload'].includes(e.request.cache)) return;
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request, { cache: 'no-cache' }).then(res => {
      if (res.ok) e.waitUntil(cache.put(e.request, res.clone()));
      return res;
    });
    if (!saved) return fresh;
    fresh.catch(() => {});
    return Promise.race([fresh.catch(() => saved), new Promise(ok => setTimeout(ok, 3000, saved))]);
  })());
});
