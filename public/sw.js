// Service worker Kitsune dinonaktifkan (2026-12-12).
// SW lama (precache build lama + CacheFirst untuk .mp4) menahan JS & video
// versi usang di browser pengguna, sehingga fix player/provider tidak pernah
// ter-load. File ini sengaja meng-unregister dirinya dan membersihkan cache.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((c) => c.navigate(c.url));
  })());
});
