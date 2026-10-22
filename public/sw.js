// PassPal service worker: makes the app installable and gives a calm offline screen.
// Pages always come from the network. Signed-in pages are never stored (on a shared phone they'd show the
// last student's details); with no connection the offline page appears, which opens the library saved on the
// phone (its items live in IndexedDB, see src/lib/offline.ts).
const CACHE = "pp-v7";
const SHELL = ["/offline", "/manifest.json", "/icon-192.png", "/kiki/worry.svg", "/kiki/face.svg", "/pdf.min.mjs", "/pdf.worker.min.mjs"];

// Save the offline basics one by one, plus the scripts and styles the offline page needs to run, so it works
// even if the student never opened it before. If a phone can't store one (low space, private mode), the
// service worker still switches on: offline support is a bonus, it must never block the app.
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then(async (c) => {
        await Promise.all(SHELL.map((u) => c.add(u).catch(() => {})));
        const page = await c.match("/offline");
        if (!page) return;
        const html = await page.clone().text();
        const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])];
        await Promise.all(assets.map((u) => c.add(u).catch(() => {})));
      })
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
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/kiki/") || /\.(png|svg|woff2?|mjs)$/.test(url.pathname)) {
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

// ---------- Notifications (web push) ----------
// The server sends { kind, title, body, url, tag, challengeId, acceptUrl, actions, requireInteraction, vibrate }.
// If PassPal is open and in front, the app shows it itself (the incoming-challenge screen or a drop-down banner)
// instead of a system notification, just like a chat app does.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "PassPal", body: e.data ? e.data.text() : "" }; }
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const front = wins.find((w) => w.visibilityState === "visible" && w.focused);
    if (front && d.kind !== "test") { front.postMessage({ type: "pp-push", data: d }); return; }
    await self.registration.showNotification(d.title || "PassPal", {
      body: d.body || "",
      tag: d.tag, renotify: !!d.tag,
      icon: "/icon-192.png", badge: "/badge-96.png", image: d.image,
      requireInteraction: !!d.requireInteraction,
      vibrate: d.vibrate || [200, 100, 200],
      actions: (d.actions || []).slice(0, 2),
      timestamp: Date.now(),
      data: { url: d.url || "/home", acceptUrl: d.acceptUrl, challengeId: d.challengeId, kind: d.kind },
    });
  })());
});

// Tapping the notification (or one of its buttons) opens PassPal on the right page; "Decline" answers
// without opening anything.
self.addEventListener("notificationclick", (e) => {
  const n = e.notification, d = n.data || {};
  n.close();
  if (e.action === "decline" && d.challengeId) {
    e.waitUntil(fetch("/api/challenge/decline", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: d.challengeId }) }).catch(() => {}));
    return;
  }
  const url = new URL((e.action === "accept" && d.acceptUrl) || d.url || "/home", self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const w = wins.find((c) => new URL(c.url).origin === self.location.origin);
    if (w) {
      await w.focus().catch(() => {});
      try { if ("navigate" in w) { await w.navigate(url); return; } } catch {}
      w.postMessage({ type: "pp-open", url });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
