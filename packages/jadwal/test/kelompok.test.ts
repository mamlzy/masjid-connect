import { describe, expect, it } from "vitest";

import {
  KELOMPOK_WAKTU,
  kelompokWaktu,
  namaKelompokWaktu,
  type KelompokWaktu,
  type TempatJadwal,
} from "../src/index.ts";

const KOTA = {
  Jakarta: { lat: -6.1754, lng: 106.8272, zonaWaktu: "WIB" },
  Makassar: { lat: -5.1477, lng: 119.4327, zonaWaktu: "WITA" },
  Jayapura: { lat: -2.5337, lng: 140.7181, zonaWaktu: "WIT" },
} satisfies Record<string, TempatJadwal>;

// Acuan Kemenag 2026-12-15: Jakarta Subuh 04:10, terbit ~05:3x, Ashar 15:17, Maghrib 18:05,
// Isya 19:21. Makassar (WITA) Ashar 15:27, Maghrib 18:13.
describe("kelompokWaktu: Sesi dikelompokkan per waktu sholat di lokasi Tempat", () => {
  it.each<[keyof typeof KOTA, string, KelompokWaktu]>([
    ["Jakarta", "03:30", "subuh"], // sebelum Subuh: ikut kelompok paling awal
    ["Jakarta", "04:30", "subuh"],
    ["Jakarta", "05:15", "subuh"],
    ["Jakarta", "06:30", "pagi_siang"], // setelah terbit
    ["Jakarta", "09:00", "pagi_siang"],
    ["Jakarta", "12:30", "pagi_siang"], // ba'da Dzuhur masih pagi–siang
    ["Jakarta", "15:00", "pagi_siang"],
    ["Jakarta", "15:30", "ashar"],
    ["Jakarta", "18:00", "ashar"],
    ["Jakarta", "18:20", "maghrib"],
    ["Jakarta", "19:00", "maghrib"],
    ["Jakarta", "19:30", "isya"],
    ["Jakarta", "23:00", "isya"],
    ["Makassar", "15:20", "pagi_siang"], // 15:20 WITA belum Ashar di Makassar
    ["Makassar", "15:40", "ashar"],
    ["Makassar", "18:10", "ashar"],
    ["Makassar", "18:30", "maghrib"],
    ["Jayapura", "05:00", "subuh"],
    ["Jayapura", "20:30", "isya"],
  ])("%s %s -> %s", (kota, jam, kelompok) => {
    expect(kelompokWaktu(KOTA[kota], "2026-12-15", jam)).toBe(kelompok);
  });

  it("urutan dan nama kelompok mengikuti hari", () => {
    expect(KELOMPOK_WAKTU.map(namaKelompokWaktu)).toEqual([
      "Ba'da Subuh",
      "Pagi – Siang",
      "Ba'da Ashar",
      "Ba'da Maghrib",
      "Ba'da Isya",
    ]);
  });
});
