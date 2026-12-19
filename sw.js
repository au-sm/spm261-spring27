/* AU Soccer League service worker.
   - precaches the app shell (My Team page, shared CSS/JS, icons)
   - network-first for pages and data/*.json, so new round results show up
     as soon as they are pushed; falls back to the last cached copy offline
   - never touches POSTs or other origins (the Apps Script backend, fonts)
   Bump VERSION (and APP_VERSION in engine/site_nav.py) when shell files
   change; activate() deletes every older cache. */
const VERSION = '2027.1.16';
const CACHE = 'aul-' + VERSION;
const BASE = '/spm261-spring27/';
const SHELL = [
  BASE, BASE + 'team/', BASE + 'manifest.webmanifest',
  BASE + 'assets/app.css?v=' + VERSION, BASE + 'assets/app.js?v=' + VERSION,
  BASE + 'assets/myteam.js?v=' + VERSION, BASE + 'assets/config.js',
  BASE + 'assets/submissions.js', BASE + 'assets/submissions.css',
  BASE + 'assets/icons/icon-192.png', BASE + 'assets/icons/icon-512.png',
  BASE + 'assets/icons/apple-touch-icon.png', BASE + 'assets/icons/crest.svg',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('aul-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // GitHub Pages sends max-age=600; pages, config and data files must
      // always be checked with the server so updates show up right away.
      // Files with ?v= in the URL change name on every update, so they can
      // use the browser cache as usual.
      const fresh = req.mode === 'navigate' || !url.searchParams.has('v');
      const res = fresh ? await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : await fetch(req);
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: url.pathname.endsWith('.json') || req.mode === 'navigate' });
      if (hit) return hit;
      if (req.mode === 'navigate') {
        return (await cache.match(BASE + 'team/')) ||
          new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title>' +
            '<body style="font-family:system-ui;background:#0a1124;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center">' +
            '<div><h1>You are offline</h1><p>Reconnect to load this page. Pages you opened before still work.</p></div>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      }
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});

// tapping a system notification focuses the app on the right page
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const href = (event.notification.data && event.notification.data.href) || BASE + 'team/';
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.includes(BASE)) { w.postMessage({ type: 'open', href }); return w.focus(); }
    }
    return self.clients.openWindow(href);
  })());
});
