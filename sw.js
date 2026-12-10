/* Service worker SWM Production — NETWORK FIRST
   Selalu ambil versi terbaru dari server; salinan cache hanya dipakai kalau sedang offline.
   Versi ini juga menghapus cache lama yang membuat halaman "nyangkut" di versi lama. */
const CACHE = 'gan-v1';

self.addEventListener('install', e => { self.skipWaiting(); });

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // Google Sheets dll. tidak disentuh
  e.respondWith((async () => {
    try {
      const res = await fetch(req, {cache: 'no-store'});
      if (res && res.ok) { const c = await caches.open(CACHE); c.put(req, res.clone()); }
      return res;
    } catch (err) {
      const hit = await caches.match(req);
      if (hit) return hit;
      throw err;
    }
  })());
});
