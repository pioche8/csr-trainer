/* CSR Exam Trainer service worker.
   Cache-first for the single-file app, with a hardened update path:
   - install fetches index.html?b=<build> (bypassing HTTP caches) and rejects any copy that is not this build
   - skipWaiting + clients.claim, so a corrected answer key activates on the next check
   - activate deletes only other csr-trainer-* caches (the OMIS trainer shares this origin)
   The page decides when to show the "Updated" banner (never during a mock). */
const BUILD = "44024f36a6e5";
const NOTE = "Teach mode, 49 new visuals, class-case summaries, new questions and example cards";
const CACHE = "csr-trainer-" + BUILD;
const EXTRA = ["manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png", "icons/favicon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const res = await fetch("index.html?b=" + BUILD, { cache: "reload" });
    if (!res.ok) throw new Error("index fetch failed: " + res.status);
    const html = await res.text();
    if (html.indexOf('data-build="' + BUILD + '"') === -1) throw new Error("stale index.html from edge; retry later");
    const page = () => new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    await cache.put("index.html", page());
    await cache.put("./", page());
    await Promise.all(EXTRA.map(async (path) => {
      try {
        const r = await fetch(path + "?b=" + BUILD, { cache: "reload" });
        if (r.ok) await cache.put(path, r);
      } catch (e) { /* optional asset */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("csr-trainer-") && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (url.pathname.endsWith("/version.json") || url.pathname.endsWith("/sw.js")) return;
  if (req.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match("index.html");
      if (hit) return hit;
      try { return await fetch(req); } catch (e) {
        return new Response("<!doctype html><meta charset=utf-8><title>Offline</title><p style='font:16px system-ui;padding:24px'>You are offline and the trainer has not been saved on this device yet. Open it once while online.</p>",
          { headers: { "Content-Type": "text/html; charset=utf-8" } });
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    return hit || fetch(req);
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "build?" && event.source) event.source.postMessage({ type: "build", build: BUILD, note: NOTE });
});
