import { describe, expect, it } from "vitest";

import {
  TIME_GROUPS,
  timeGroup,
  timeGroupName,
  type TimeGroup,
  type SchedulePlace,
} from "../src/index.ts";

const CITIES = {
  Jakarta: { lat: -6.1754, lng: 106.8272, timeZone: "WIB" },
  Makassar: { lat: -5.1477, lng: 119.4327, timeZone: "WITA" },
  Jayapura: { lat: -2.5337, lng: 140.7181, timeZone: "WIT" },
} satisfies Record<string, SchedulePlace>;

// Acuan Kemenag 2026-12-15: Jakarta Subuh 04:10, terbit ~05:3x, Ashar 15:17, Maghrib 18:05,
// Isya 19:21. Makassar (WITA) Ashar 15:27, Maghrib 18:13.
describe("kelompokWaktu: Sesi dikelompokkan per waktu sholat di lokasi Tempat", () => {
  it.each<[keyof typeof CITIES, string, TimeGroup]>([
    ["Jakarta", "03:30", "fajr"], // sebelum Subuh: ikut kelompok paling awal
    ["Jakarta", "04:30", "fajr"],
    ["Jakarta", "05:15", "fajr"],
    ["Jakarta", "06:30", "morning"], // setelah terbit
    ["Jakarta", "09:00", "morning"],
    ["Jakarta", "12:30", "morning"], // ba'da Dzuhur masih pagi–siang
    ["Jakarta", "15:00", "morning"],
    ["Jakarta", "15:30", "asr"],
    ["Jakarta", "18:00", "asr"],
    ["Jakarta", "18:20", "maghrib"],
    ["Jakarta", "19:00", "maghrib"],
    ["Jakarta", "19:30", "isha"],
    ["Jakarta", "23:00", "isha"],
    ["Makassar", "15:20", "morning"], // 15:20 WITA belum Ashar di Makassar
    ["Makassar", "15:40", "asr"],
    ["Makassar", "18:10", "asr"],
    ["Makassar", "18:30", "maghrib"],
    ["Jayapura", "05:00", "fajr"],
    ["Jayapura", "20:30", "isha"],
  ])("%s %s -> %s", (city, time, group) => {
    expect(timeGroup(CITIES[city], "2026-12-15", time)).toBe(group);
  });

  it("urutan dan nama kelompok mengikuti hari", () => {
    expect(TIME_GROUPS.map(timeGroupName)).toEqual([
      "Ba'da Subuh",
      "Pagi – Siang",
      "Ba'da Ashar",
      "Ba'da Maghrib",
      "Ba'da Isya",
    ]);
  });
});
