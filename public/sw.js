// PassPal service worker: makes the app installable and gives a calm offline screen.
// Pages always come from the network. Signed-in pages are never stored (on a shared phone they'd show the
// last student's details); with no connection the offline page appears, which can open saved handouts.
const CACHE = "pp-v4";
const SHELL = ["/offline", "/manifest.json", "/icon-192.png", "/kiki/worry.svg", "/kiki/face.svg"];

// Save the offline basics one by one. If a phone can't store one (low space, private mode), the
// service worker still switches on: offline support is a bonus, it must never block the app.
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {}))))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  // Static files: serve from cache, fill the cache on first use.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/kiki/") || /\.(png|svg|woff2?)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
    return;
  }

  // Pages: always the network; the offline page when there's no connection.
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).catch(() => caches.match("/offline").then((hit) => hit || Response.error())));
  }
});
