// Minimaler Service Worker: App-Shell offline verfügbar, Daten immer live von Supabase.
const CACHE = "einkauf-v2";
const ROOT = new URL("./", self.registration.scope).pathname; // z. B. "/einkaufsliste/"

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([ROOT])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Nur eigene GET-Requests; Supabase (andere Domain) läuft nie über den Cache.
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  // Network-first, Fallback Cache (Offline-Start im Laden mit schlechtem Empfang)
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match(ROOT)))
  );
});
