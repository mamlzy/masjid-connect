import { describe, expect, it } from "vitest";

import { assetUrlsIn, cachesToDelete, strategyFor } from "../src/sw/strategy.ts";

const ORIGIN = "https://masjidconnect.id";
const get = (url: string, mode = "no-cors") => ({ url, method: "GET", mode });

describe("strategyFor: what the service worker does with a request", () => {
  it.each([
    ["hashed build assets: cache first", get(`${ORIGIN}/assets/kajianku-B2YjXWaG.js`), "asset"],
    ["icons and manifest: cache first", get(`${ORIGIN}/icons/icon-192.png`), "asset"],
    ["manifest", get(`${ORIGIN}/manifest.json`), "asset"],
    [
      "API calls carry user data: never touched",
      get("https://api.masjidconnect.id/rpc/x"),
      "ignore",
    ],
    [
      "other origins (map tiles): never touched",
      get("https://tiles.openfreemap.org/planet"),
      "ignore",
    ],
    ["non-GET", { url: `${ORIGIN}/assets/a.js`, method: "POST", mode: "cors" }, "ignore"],
    ["server functions", get(`${ORIGIN}/_serverFn/abc`), "ignore"],
    ["dev modules", get(`${ORIGIN}/src/routes/kajianku.tsx`), "ignore"],
  ])("%s", (_, request, kind) => {
    expect(strategyFor(request, ORIGIN).kind).toBe(kind);
  });

  it("navigations go to the network; offline, Kajianku falls back to its shell", () => {
    expect(strategyFor(get(`${ORIGIN}/kajianku`, "navigate"), ORIGIN)).toEqual({
      kind: "navigate",
      fallback: "/kajianku",
    });
    expect(strategyFor(get(`${ORIGIN}/kajianku/?x=1`, "navigate"), ORIGIN)).toEqual({
      kind: "navigate",
      fallback: "/kajianku",
    });
    expect(strategyFor(get(`${ORIGIN}/peta`, "navigate"), ORIGIN)).toEqual({
      kind: "navigate",
      fallback: "/offline.html",
    });
  });
});

describe("assetUrlsIn: assets the Kajianku shell needs, precached on install", () => {
  it("collects unique same-origin /assets/ URLs from the HTML", () => {
    const html = `<link rel="stylesheet" href="/assets/globals-Ab1.css"/>
      <link rel="modulepreload" href="/assets/main-X_9.js"/><script type="module" src="/assets/main-X_9.js"></script>
      <script>self.$R={"preload":["/assets/kajianku-B2YjXWaG.js"]}</script>
      <img src="https://cdn.example.com/assets/x.png">`;
    expect(assetUrlsIn(html).toSorted()).toEqual([
      "/assets/globals-Ab1.css",
      "/assets/kajianku-B2YjXWaG.js",
      "/assets/main-X_9.js",
    ]);
  });
});

describe("cachesToDelete: on activate, drop caches of older service worker versions", () => {
  it("keeps this version's caches and per-Pengguna data", () => {
    expect(
      cachesToDelete(
        ["mc-sw-v1-shell", "mc-sw-v1-assets", "mc-sw-v2-shell", "mc-pengguna-u1", "x"],
        "v2",
      ),
    ).toEqual(["mc-sw-v1-shell", "mc-sw-v1-assets"]);
  });
});
