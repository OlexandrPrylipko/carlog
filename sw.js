/* CarLOG PWA service worker: офлайн-оболонка + файли з IndexedDB за адресою _blob/<id> */
const CACHE = 'carlog-v202701021247';
const SLOW_MS = 3000;
let slowUntil = 0;   // після повільної відповіді ~20 с одразу віддаємо копію (решта файлів сторінки не чекає ще по 3 с)
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'i18n.js', 'pwa.js', 'cloud.js', 'supabase.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'empty.jpg', 'empty-svc.jpg', 'empty-fuel.jpg', 'empty-care.jpg', 'empty-misc.jpg', 'car-default.jpg', 'car-thumb.jpg', 'car-default-43.jpg', 'empty-fine.webp', 'empty-toll.webp', 'empty-park.webp', 'empty-docs.webp', 'empty-tire.webp', 'empty-wash.webp', 'empty-fuel.webp', 'empty-price.webp', 'empty-costs.webp', 'empty-miles.webp', 'empty-timeline.webp', 'empty-stats.webp', 'empty-next.webp', 'empty-recs.webp', 'empty-align.webp', 'empty-history.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'carlog-push').map(k => caches.delete(k)))).then(() => self.clients.claim())); });

const getBlob = id => new Promise(ok => { const r = indexedDB.open('carlog', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('blobs');
  r.onsuccess = () => { try { const d = r.result, g = d.transaction('blobs').objectStore('blobs').get(id); g.onsuccess = () => { ok(g.result || null); d.close(); }; g.onerror = () => { ok(null); d.close(); }; } catch (e) { ok(null); } };
  r.onerror = () => ok(null); });

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url); if (url.origin !== location.origin) return;
  const m = url.pathname.match(/\/_blob\/([^/?#]+)$/);
  if (m) { e.respondWith(getBlob(decodeURIComponent(m[1])).then(v => v ? new Response(v.blob, { headers: { 'Content-Type': v.type || v.blob.type || 'application/octet-stream', 'Cache-Control': 'no-store' } }) : new Response('', { status: 404 }))); return; }
  // файл версії — завжди лише з мережі
  if (url.pathname.endsWith('/version.json')) return;
  // мережа першою (з перевіркою свіжості, щоб оновлення приходили одразу), кеш — якщо офлайн.
  // Поганий інтернет: якщо мережа не відповіла за 3 с, а копія є — віддаємо копію; свіжий файл докачається у фоні.
  const net = fetch(req, { cache: 'no-cache' }).then(res => { if (res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); } return res; });
  const cached = () => caches.match(req, { ignoreSearch: true }).then(h => h || (req.mode === 'navigate' ? caches.match('index.html') : undefined));
  e.respondWith(new Promise(resolve => {
    let done = false; const finish = r => { if (!done && r) { done = true; resolve(r); } };
    if (Date.now() < slowUntil) cached().then(finish);
    const t = setTimeout(() => cached().then(h => { if (h) slowUntil = Date.now() + 20000; finish(h); }), SLOW_MS);
    net.then(r => { clearTimeout(t); slowUntil = 0; finish(r); }).catch(() => { clearTimeout(t); cached().then(h => finish(h || Response.error())); });
  }));
  e.waitUntil(net.catch(() => {}));
});

/* сповіщення */
self.addEventListener('push', e => {
  let m = {}; try { m = e.data ? e.data.json() : {}; } catch (x) { m = { title: 'CarLOG', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(m.title || 'CarLOG', { body: m.body || '', tag: m.tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: m.url || '' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '', self.registration.scope).href;
  e.waitUntil((async () => {
    // куди вести — кладемо в сховище: iPhone інколи відкриває застосунок без адреси й без повідомлення
    try { const c = await caches.open('carlog-push'); await c.put('target', new Response(JSON.stringify({ url, t: Date.now() }))); } catch (x) {}
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    if (c) { try { c.postMessage({ type: 'carlog-go', url }); } catch (x) {} try { return await c.focus(); } catch (x) { return; } }
    return self.clients.openWindow(url);
  })());
});
