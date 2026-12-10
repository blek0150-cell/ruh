const CACHE = "ruh-shell-v6";
const FILES = ["./", "./index.html", "./styles.css", "./js/config.js", "./js/api.js", "./js/i18n.js", "./js/app.js", "./privacy.html", "./manifest.webmanifest", "./assets/icon.svg"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Мережа першою, кеш лише як запасний варіант. Запити до бекенду (інший домен) не чіпаємо.
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  if (new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(r).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); return res; })
      .catch(() => caches.match(r).then(hit => hit || caches.match("./index.html")))
  );
});
