// BenchCraft Live Feed — Minimal Network-First PWA Service Worker
// Designed for installability and graceful offline fallback WITHOUT ever serving
// stale HTML across Vite hashed deploys.

const OFFLINE_CACHE = 'benchcraft-live-pwa-v1';
const OFFLINE_FALLBACK_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>BenchCraft Live Feed — Offline</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#141210;color:#f5f5f4;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}
    .card{max-width:420px;background:#1c1917;border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:28px}
    h1{margin:0 0 10px;font-size:20px;color:#fcd34d}
    p{margin:0 0 18px;font-size:14px;line-height:1.5;color:#d6d3d1}
    button{background:#f59e0b;color:#1c1917;border:0;border-radius:12px;padding:10px 18px;font-weight:700;cursor:pointer}
  </style>
</head>
<body>
  <div class="card">
    <h1>BenchCraft Live Feed</h1>
    <p>You appear to be offline right now. Reconnect your workshop Wi-Fi to resume live stream monitoring.</p>
    <button onclick="location.reload()">Retry Connection</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) =>
        cache.addAll(['/pwa-icon-192.png', '/pwa-icon-512.png', '/live-feed.webmanifest']).catch(() => {})
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== OFFLINE_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept /assets/* or /api/* — let HTTP immutable cache & live network handle them directly
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/api/')) {
    return;
  }

  // Network-first for page navigations so fresh HTML & current Vite hashes always load cleanly
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(
        () =>
          new Response(OFFLINE_FALLBACK_HTML, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
      )
    );
    return;
  }

  // Cache fallback for PWA icons & manifest only
  if (
    url.pathname === '/live-feed.webmanifest' ||
    url.pathname === '/pwa-icon-192.png' ||
    url.pathname === '/pwa-icon-512.png' ||
    url.pathname === '/pwa-icon-512-maskable.png' ||
    url.pathname === '/apple-touch-icon.png'
  ) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(OFFLINE_CACHE).then((c) => c.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
  }
});
