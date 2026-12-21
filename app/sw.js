const CACHE = "command-centre-1.0.0";

const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./js/main.js",
  "./js/dom.js",
  "./js/money.js",
  "./js/calc.js",
  "./js/numbering.js",
  "./js/licence.js",
  "./js/docs.js",
  "./js/pricebook.js",
  "./js/backup.js",
  "./js/v1import.js",
  "./js/defaults.js",
  "./js/db.js",
  "./js/store.js",
  "./js/pdf.js",
  "./js/pwa.js",
  "./js/pricer-model.js",
  "./js/font-data.js",
  "./js/ui/app.js",
  "./js/ui/dashboard.js",
  "./js/ui/leads.js",
  "./js/ui/pricer.js",
  "./js/ui/documents.js",
  "./js/ui/pricebook.js",
  "./js/ui/templates.js",
  "./js/ui/settings.js",
  "./js/ui/setup.js",
  "./js/ui/preview.js",
  "./vendor/jspdf.umd.min.js",
  "./vendor/nacl-fast.min.js",
  "./fonts/source-sans-3-400.woff2",
  "./fonts/source-sans-3-600.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./data/sample-pricebook.json",
  "./data/sample-data.json",
  "../config.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;
  if (url.pathname.endsWith("/sw.js")) return;
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => {
      if (response.ok && url.pathname.includes("/app/")) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.match("./index.html"))),
  );
});
