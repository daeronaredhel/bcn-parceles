/// <reference lib="webworker" />
// Service worker: guarda l'app al mòbil i serveix els mapes descarregats sense connexió.
import { clientsClaim } from "workbox-core";
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from "workbox-precaching";
import { createPartialResponse } from "workbox-range-requests";
import { NavigationRoute, registerRoute } from "workbox-routing";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | PrecacheEntry)[] };

/** Ha de coincidir amb PACKS_CACHE de src/lib/offline.ts. */
const PACKS_CACHE = "bcn-paquets";

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
clientsClaim();

// Qualsevol adreça de l'app obre la pàgina principal (també sense connexió).
registerRoute(new NavigationRoute(createHandlerBoundToURL("index.html")));

// Fitxers de mapa: si s'han descarregat, es serveixen des del mòbil (també a trossos, «Range»).
const dataPrefix = new URL("data/", self.registration.scope).href;
registerRoute(
  ({ url }) => url.href.startsWith(dataPrefix),
  async ({ request }) => {
    const cache = await caches.open(PACKS_CACHE);
    const cached = await cache.match(request.url, { ignoreSearch: true, ignoreVary: true });
    if (cached) {
      return request.headers.has("range") ? createPartialResponse(request, cached) : cached;
    }
    return fetch(request);
  },
);
