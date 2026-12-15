import { describe, expect, it } from "vitest";

import {
  kajiankuView,
  pekanTersimpan,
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
  const tersimpan = { penggunaId: "aisyah" };
  const dasar = { offline: false, signedOutConfirmed: false };

  it.each([
    ["signed in: live data", { saya: aisyah, stored: undefined }, "online"],
    ["session still loading", { saya: undefined, stored: tersimpan }, "loading"],
    ["no session, storage not read yet", { saya: null, stored: undefined }, "loading"],
    ["no session, nothing stored", { saya: null, stored: null }, "signedOut"],
    [
      "no session, stored, network down",
      { saya: null, stored: tersimpan, offline: true },
      "offline",
    ],
    [
      "no session, stored, API says signed out",
      { saya: null, stored: tersimpan, signedOutConfirmed: true },
      "signedOut",
    ],
    ["no session, stored, still checking", { saya: null, stored: tersimpan }, "loading"],
  ] as const)("%s", (_, keadaan, view) => {
    expect(kajiankuView({ ...dasar, ...keadaan })).toBe(view);
  });
});

describe("pekanTersimpan: offline, only pekan inside the stored range can be shown", () => {
  const rentang = { dari: "2026-12-14", sampai: "2027-01-10" };

  it.each([
    ["2026-12-15", true],
    ["2026-12-14", true],
    ["2027-01-10", true], // Ahad of the last stored pekan
    ["2027-01-11", false],
    ["2026-12-13", false], // Ahad of the previous pekan
  ])("%s -> %s", (tanggal, ada) => {
    expect(pekanTersimpan(rentang, tanggal)).toBe(ada);
  });
});
