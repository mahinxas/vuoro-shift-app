// Keeps the app page, logo, font and icons on the phone, so Vuoro opens even with a bad signal.
// The page always comes from the server when it answers within 4 seconds; the copy is only the fallback.
// Shifts, hours and sign-in (/api/) and the admin screen (/_/) are never stored here.
const CACHE = "vuoro-1";
const SHELL = ["/", "/logo.jpg", "/manifest.json", "/icons/icon-192.png", "/icons/favicon-32.png", "/fonts/mona-sans-latin-wght-normal.woff2"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  // one missing file must not stop the rest
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function fromNetwork(req) {
  const res = await fetch(req);
  if (res.status === 200) { const c = await caches.open(CACHE); await c.put(req, res.clone()); }
  return res;
}
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_/")) return;
  const page = req.mode === "navigate";
  if (!page && !/^\/(fonts|icons|vendor)\/|^\/(logo\.jpg|manifest\.json)$/.test(url.pathname)) return;

  const net = fromNetwork(req);
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const saved = await caches.match(req, { ignoreSearch: page });
    if (!saved) return net;
    if (!page) return saved;
    const slow = new Promise((ok) => setTimeout(() => ok(null), 4000));
    const res = await Promise.race([net.catch(() => null), slow]);
    return res && res.status < 500 ? res : saved;
  })());
});
