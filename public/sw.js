// Piza-House : service worker minimal.
// Aucun cache des pages, API, sessions ou donnees.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Laisser le navigateur effectuer la requete normalement.
});
