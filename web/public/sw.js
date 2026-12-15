// App-shell service worker: static assets cache-first, pages stale-while-revalidate,
// API never cached here (the app keeps its own copy of the last data it showed).
const CACHE = "inkwell-v4";
const SHELL = ["/", "/write", "/library", "/progress", "/challenge", "/settings", "/piece", "/edit", "/login", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/__/")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(event.request).then(
        (hit) =>
          hit ||
          fetch(event.request).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(event.request, copy));
            return res;
          }),
      ),
    );
    return;
  }

  // Pages: serve the cached shell at once and refresh it in the background, so the
  // app opens instantly; the new version shows on the next open.
  if (event.request.mode === "navigate") {
    const cached = caches.match(url.pathname);
    const fresh = fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(url.pathname, copy));
        }
        return res;
      })
      .catch(() => null);
    event.waitUntil(fresh);
    event.respondWith(cached.then((hit) => hit || fresh.then((res) => res || caches.match("/"))));
  }
});
