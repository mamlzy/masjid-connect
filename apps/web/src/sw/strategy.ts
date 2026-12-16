/**
 * Pure rules for the service worker (no worker globals here, so they can be tested).
 *
 * Privacy rule: the service worker never caches API responses or documents rendered with
 * the Visitor's cookies. It only caches build assets, public files, and the My Lectures shell
 * fetched without credentials (the anonymous version). User data for offline My Lectures is
 * stored by the page itself, per User (see `lib/offline.ts`).
 */

/** Prefix of every cache the service worker owns. Data caches use another prefix. */
export const SW_CACHE_PREFIX = "mc-sw-";

export function cacheNames(version: string) {
  return {
    /** Offline shell documents (anonymous My Lectures shell, offline page). */
    shell: `${SW_CACHE_PREFIX}${version}-shell`,
    /** Hashed build assets and public files. */
    assets: `${SW_CACHE_PREFIX}${version}-assets`,
  };
}

/** Shell served for an offline navigation to My Lectures; the page fills in cached data. */
export const MY_LECTURES_SHELL = "/kajianku";
/** Shown for any other offline navigation. */
export const OFFLINE_PAGE = "/offline.html";

/** Public files precached on install. */
export const PUBLIC_FILES = [
  OFFLINE_PAGE,
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon.svg",
  "/favicon.ico",
];

export type RequestLike = { url: string; method: string; mode: string };

export type Strategy =
  /** Cache first, then network (and store). Only for immutable or public files. */
  | { kind: "asset" }
  /** Network only; when the network fails, serve `fallback` from the shell cache. */
  | { kind: "navigate"; fallback: string }
  /** Let the browser handle it. */
  | { kind: "ignore" };

export function strategyFor(request: RequestLike, origin: string): Strategy {
  if (request.method !== "GET") return { kind: "ignore" };
  const url = new URL(request.url);
  // Other origins include the API: its responses are User data and are never cached.
  if (url.origin !== origin) return { kind: "ignore" };
  if (request.mode === "navigate") {
    const path = url.pathname.replace(/\/+$/, "");
    return {
      kind: "navigate",
      fallback: path === MY_LECTURES_SHELL ? MY_LECTURES_SHELL : OFFLINE_PAGE,
    };
  }
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    return { kind: "asset" };
  }
  if (PUBLIC_FILES.includes(url.pathname)) return { kind: "asset" };
  return { kind: "ignore" };
}

/** Same-origin `/assets/...` URLs referenced by an HTML document (links, scripts, inline JSON). */
export function assetUrlsIn(html: string): string[] {
  const found = html.matchAll(/["'(=](\/assets\/[\w.\-/]+)/g);
  return [...new Set(Array.from(found, (m) => m[1]!))];
}

/** Caches from older service worker versions. Data caches (other prefixes) are kept. */
export function cachesToDelete(existing: string[], version: string): string[] {
  const current = Object.values(cacheNames(version));
  return existing.filter((name) => name.startsWith(SW_CACHE_PREFIX) && !current.includes(name));
}
