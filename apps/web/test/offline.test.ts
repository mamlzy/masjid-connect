import { describe, expect, it } from "vitest";

import {
  myLecturesView,
  savedWeek,
  userCacheName,
  userCachesToDelete,
  userCacheToRead,
} from "../src/lib/offline.ts";

describe("per-Pengguna data caches", () => {
  const caches = ["mc-sw-v1-shell", userCacheName("aisyah"), userCacheName("budi")];

  it("keeps only the signed-in Pengguna's data; signed out keeps none", () => {
    expect(userCachesToDelete(caches, "aisyah")).toEqual([userCacheName("budi")]);
    expect(userCachesToDelete(caches, null)).toEqual([
      userCacheName("aisyah"),
      userCacheName("budi"),
    ]);
  });

  it("offline, reads the one stored Pengguna; with several, trusts none", () => {
    expect(userCacheToRead(["mc-sw-v1-shell", userCacheName("aisyah")])).toBe(
      userCacheName("aisyah"),
    );
    expect(userCacheToRead(caches)).toBeNull();
    expect(userCacheToRead(["mc-sw-v1-shell"])).toBeNull();
  });
});

describe("kajiankuView: which Kajianku to show", () => {
  const aisyah = { id: "aisyah" };
  const stored = { userId: "aisyah" };
  const base = { offline: false, signedOutConfirmed: false };

  it.each([
    ["signed in: live data", { me: aisyah, stored: undefined }, "online"],
    ["session still loading", { me: undefined, stored }, "loading"],
    ["no session, storage not read yet", { me: null, stored: undefined }, "loading"],
    ["no session, nothing stored", { me: null, stored: null }, "signedOut"],
    ["no session, stored, network down", { me: null, stored, offline: true }, "offline"],
    [
      "no session, stored, API says signed out",
      { me: null, stored, signedOutConfirmed: true },
      "signedOut",
    ],
    ["no session, stored, still checking", { me: null, stored }, "loading"],
  ] as const)("%s", (_, state, view) => {
    expect(myLecturesView({ ...base, ...state })).toBe(view);
  });
});

describe("pekanTersimpan: offline, only pekan inside the stored range can be shown", () => {
  const range = { from: "2026-12-14", until: "2027-01-10" };

  it.each([
    ["2026-12-15", true],
    ["2026-12-14", true],
    ["2027-01-10", true], // Ahad of the last stored pekan
    ["2027-01-11", false],
    ["2026-12-13", false], // Ahad of the previous pekan
  ])("%s -> %s", (date, exists) => {
    expect(savedWeek(range, date)).toBe(exists);
  });
});
