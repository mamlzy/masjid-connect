import {
  assetUrlsIn,
  cacheNames,
  cachesToDelete,
  MY_LECTURES_SHELL,
  PUBLIC_FILES,
  strategyFor,
} from "./strategy.ts";

/**
 * Offline caching: build assets cache-first, navigations network-only with an offline
 * fallback (the anonymous My Lectures shell, or the offline page). See `strategy.ts` for the
 * rules, including why no API response or signed-in document is ever cached.
 */
export function installCaching(sw: ServiceWorkerGlobalScope, version: string) {
  const names = cacheNames(version);

  sw.addEventListener("install", (event) => {
    event.waitUntil(precache(names).then(() => sw.skipWaiting()));
  });

  sw.addEventListener("activate", (event) => {
    event.waitUntil(
      (async () => {
        const old = cachesToDelete(await caches.keys(), version);
        await Promise.all(old.map((name) => caches.delete(name)));
        await sw.clients.claim();
      })(),
    );
  });

  sw.addEventListener("fetch", (event) => {
    const strategy = strategyFor(event.request, sw.location.origin);
    if (strategy.kind === "asset") {
      event.respondWith(cacheFirst(event.request, names.assets));
    } else if (strategy.kind === "navigate") {
      event.respondWith(networkOrFallback(event.request, strategy.fallback, names));
    }
  });
}

type Names = ReturnType<typeof cacheNames>;

async function precache(names: Names) {
  // Without cookies the server renders the anonymous page: no User data in the cache.
  const shell = await fetch(MY_LECTURES_SHELL, { credentials: "omit", cache: "no-store" });
  if (!shell.ok || shell.redirected) throw new Error(`My Lectures shell: HTTP ${shell.status}`);
  const html = await shell.clone().text();
  await (await caches.open(names.shell)).put(MY_LECTURES_SHELL, shell);
  const assets = await caches.open(names.assets);
  await assets.addAll([...PUBLIC_FILES, ...assetUrlsIn(html)]);
}

async function cacheFirst(request: Request, cacheName: string): Promise<Response> {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") await cache.put(request, response.clone());
  return response;
}

async function networkOrFallback(
  request: Request,
  fallback: string,
  names: Names,
): Promise<Response> {
  try {
    return await fetch(request);
  } catch (error) {
    const cached =
      (await (await caches.open(names.shell)).match(fallback)) ??
      (await (await caches.open(names.assets)).match(fallback));
    if (cached) return cached;
    throw error;
  }
}
