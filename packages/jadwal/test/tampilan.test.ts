import { describe, expect, it } from "vitest";

import { HARI, formatJam, namaHari, pekanDari, tanggalLokal, zonaDariIana } from "../src/index.ts";

describe("formatJam", () => {
  it.each([
    { jam: "19:30", tempat: "WITA", pengunjung: undefined, hasil: "19:30 WITA" },
    { jam: "19:30", tempat: "WITA", pengunjung: "WITA", hasil: "19:30 WITA" },
    { jam: "19:30", tempat: "WITA", pengunjung: "WIB", hasil: "19:30 WITA (18:30 WIB)" },
    { jam: "19:30", tempat: "WIB", pengunjung: "WIT", hasil: "19:30 WIB (21:30 WIT)" },
    { jam: "05:00", tempat: "WIB", pengunjung: null, hasil: "05:00 WIB" },
    { jam: "00:30", tempat: "WIT", pengunjung: "WIB", hasil: "00:30 WIT (22:30 WIB)" },
    { jam: "23:15", tempat: "WIB", pengunjung: "WIT", hasil: "23:15 WIB (01:15 WIT)" },
  ] as const)(
    "$jam $tempat untuk pengunjung $pengunjung -> $hasil",
    ({ jam, tempat, pengunjung, hasil }) => {
      expect(formatJam(jam, tempat, pengunjung)).toBe(hasil);
    },
  );
});

describe("zonaDariIana", () => {
  it.each([
    { iana: "Asia/Jakarta", zona: "WIB" },
    { iana: "Asia/Pontianak", zona: "WIB" },
    { iana: "Asia/Makassar", zona: "WITA" },
    { iana: "Asia/Jayapura", zona: "WIT" },
    { iana: "Europe/London", zona: null },
  ])("$iana -> $zona", ({ iana, zona }) => {
    expect(zonaDariIana(iana)).toBe(zona);
  });
});

describe("hari dan pekan", () => {
  it("pekan dimulai Senin dan hari ketujuh bernama Ahad", () => {
    expect(HARI.map(namaHari)).toEqual([
      "Senin",
      "Selasa",
      "Rabu",
      "Kamis",
      "Jumat",
      "Sabtu",
      "Ahad",
    ]);
  });

  it.each([
    { kasus: "di tengah pekan", tanggal: "2026-12-17", senin: "2026-12-14", ahad: "2026-12-20" },
    { kasus: "hari Senin", tanggal: "2026-12-14", senin: "2026-12-14", ahad: "2026-12-20" },
    {
      kasus: "hari Ahad masuk pekan yang berakhir hari itu",
      tanggal: "2026-12-20",
      senin: "2026-12-14",
      ahad: "2026-12-20",
    },
    {
      kasus: "melewati pergantian tahun",
      tanggal: "2027-01-01",
      senin: "2026-12-28",
      ahad: "2027-01-03",
    },
  ])("pekanDari: $kasus", ({ tanggal, senin, ahad }) => {
    const pekan = pekanDari(tanggal);
    expect(pekan).toHaveLength(7);
    expect(pekan[0]).toEqual({ tanggal: senin, hari: "monday" });
    expect(pekan[6]).toEqual({ tanggal: ahad, hari: "sunday" });
  });
});

describe("tanggalLokal", () => {
  it.each([
    { waktu: "2026-12-15T16:30:00Z", zona: "WIB", tanggal: "2026-12-15" },
    { waktu: "2026-12-15T17:00:00Z", zona: "WIB", tanggal: "2026-12-16" },
    { waktu: "2026-12-15T15:30:00Z", zona: "WIT", tanggal: "2026-12-16" },
  ] as const)("$waktu di $zona -> $tanggal", ({ waktu, zona, tanggal }) => {
    expect(tanggalLokal(new Date(waktu), zona)).toBe(tanggal);
  });
});
