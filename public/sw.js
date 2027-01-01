// Piza-House : service worker prudent.
// Cache-first uniquement pour les fichiers immuables ou versionnés :
// assets Vite hashés, audio soundboard versionné (?v=), icônes
// versionnées par l'événement. Jamais de cache pour les pages, l'API,
// les sessions, les salles ou les réponses.
const CACHE_NAME = "piza-house-static-v32";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

// Un service worker en attente (onglet/PWA gardé ouvert) peut être
// activé tout de suite à la demande de la page : sinon l'ancien
// cache et l'ancien bundle restent en place jusqu'à fermeture.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isCacheable(url) {
  if (url.pathname.startsWith("/assets/")) return true;
  if (url.pathname.startsWith("/audio/") && url.searchParams.has("v")) return true;
  if (url.pathname.startsWith("/icons/") && url.searchParams.has("v")) return true;
  return false;
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (!isCacheable(url)) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached) return cached;
      const response = await fetch(event.request);
      if (response.ok) {
        cache.put(event.request, response.clone()).catch(() => {});
      }
      return response;
    })
  );
});
