import { describe, expect, it } from "vitest";

import {
  computeOccurrences,
  prayerSchedule,
  type Lecture,
  type Exception,
  type SchedulePlace,
} from "../src/index.ts";

const BANDUNG_MOSQUE: SchedulePlace = { lat: -6.9218, lng: 107.6071, timeZone: "WIB" };

function lecture(overrides: Partial<Lecture<string>> = {}): Lecture<string> {
  return {
    pattern: { kind: "weekly", days: ["tuesday"] },
    timing: { kind: "fixed", time: "19:30" },
    speakers: ["ust-a"],
    ...overrides,
  };
}

describe("hitungSesi: pola mingguan", () => {
  it.each([
    {
      testCase: "satu hari: Selasa di Desember 2026",
      days: ["tuesday"] as const,
      from: "2026-12-01",
      until: "2026-12-31",
      dates: ["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22", "2026-12-29"],
    },
    {
      testCase: "beberapa hari dalam sepekan, urut tanggal",
      days: ["thursday", "monday"] as const,
      from: "2026-12-14",
      until: "2026-12-20",
      dates: ["2026-12-14", "2026-12-17"],
    },
    {
      testCase: "Ahad di batas rentang ikut dihitung",
      days: ["sunday"] as const,
      from: "2026-12-13",
      until: "2026-12-20",
      dates: ["2026-12-13", "2026-12-20"],
    },
    {
      testCase: "rentang yang melewati pergantian tahun",
      days: ["friday"] as const,
      from: "2026-12-28",
      until: "2027-01-10",
      dates: ["2027-01-01", "2027-01-08"],
    },
    {
      testCase: "tidak ada hari itu dalam rentang",
      days: ["wednesday"] as const,
      from: "2026-12-17",
      until: "2026-12-22",
      dates: [],
    },
  ])("$kasus", ({ days, from, until, dates }) => {
    const occurrences = computeOccurrences({
      lecture: lecture({ pattern: { kind: "weekly", days: [...days] } }),
      place: BANDUNG_MOSQUE,
      range: { from, until },
    });
    expect(occurrences.map((s) => s.date)).toEqual(dates);
  });

  it("Sesi berjam pasti memakai jam lokal Tempat, tidak ditandai perkiraan", () => {
    const [occurrence] = computeOccurrences({
      lecture: lecture(),
      place: BANDUNG_MOSQUE,
      range: { from: "2026-12-15", until: "2026-12-15" },
    });
    expect(occurrence).toMatchObject({
      date: "2026-12-15",
      day: "tuesday",
      startTime: "19:30",
      estimate: false,
      speakers: ["ust-a"],
      cancelled: false,
    });
    expect(occurrence?.start.toISOString()).toBe("2026-12-15T12:30:00.000Z");
  });
});

describe("hitungSesi: pola bulanan pekan ke-N", () => {
  it.each([
    {
      testCase: "Sabtu pekan ke-1 dan ke-3 (Desember 2026)",
      day: "saturday" as const,
      weeksOfMonth: [1, 3],
      from: "2026-12-01",
      until: "2026-12-31",
      dates: ["2026-12-05", "2026-12-19"],
    },
    {
      // 1 Desember 2026 jatuh hari Selasa, jadi Senin pertama adalah tanggal 7,
      // bukan Senin di "minggu pertama" kalender.
      testCase: "kemunculan ke-N hari itu, bukan baris ke-N kalender",
      day: "monday" as const,
      weeksOfMonth: [1],
      from: "2026-12-01",
      until: "2026-12-31",
      dates: ["2026-12-07"],
    },
    {
      testCase: "pekan ke-5 hanya di bulan yang punya 5 kemunculan",
      day: "tuesday" as const,
      weeksOfMonth: [5],
      from: "2026-12-01",
      until: "2027-03-31",
      // Selasa ke-5: Desember 2026 (29) dan Maret 2027 (30). Januari dan Februari 2027 tidak punya.
      dates: ["2026-12-29", "2027-03-30"],
    },
    {
      testCase: "rentang di tengah bulan tetap menghitung dari awal bulan",
      day: "sunday" as const,
      weeksOfMonth: [2, 4],
      from: "2026-12-10",
      until: "2027-01-15",
      dates: ["2026-12-13", "2026-12-27", "2027-01-10"],
    },
  ])("$kasus", ({ day, weeksOfMonth, from, until, dates }) => {
    const occurrences = computeOccurrences({
      lecture: lecture({ pattern: { kind: "monthly", day, weeksOfMonth } }),
      place: BANDUNG_MOSQUE,
      range: { from, until },
    });
    expect(occurrences.map((s) => s.date)).toEqual(dates);
  });
});

describe("hitungSesi: Kajian Sekali", () => {
  it.each([
    {
      testCase: "tanggal di dalam rentang",
      from: "2026-12-01",
      until: "2026-12-31",
      dates: ["2026-12-20"],
    },
    {
      testCase: "tanggal di ujung rentang",
      from: "2026-12-20",
      until: "2026-12-20",
      dates: ["2026-12-20"],
    },
    { testCase: "tanggal di luar rentang", from: "2026-12-21", until: "2027-01-31", dates: [] },
  ])("$kasus", ({ from, until, dates }) => {
    const occurrences = computeOccurrences({
      lecture: lecture({ pattern: { kind: "one_off", date: "2026-12-20" } }),
      place: BANDUNG_MOSQUE,
      range: { from, until },
    });
    expect(occurrences.map((s) => s.date)).toEqual(dates);
  });
});

describe("hitungSesi: Perubahan", () => {
  const DECEMBER_WEEK_3 = { from: "2026-12-14", until: "2026-12-31" };
  const TUESDAY_RECURRING = lecture({
    pattern: { kind: "weekly", days: ["tuesday"] },
    timing: { kind: "fixed", time: "19:30" },
    speakers: ["ust-a", "ust-b"],
  });

  function occurrenceWith(exceptions: Exception<string>[]) {
    return computeOccurrences({
      lecture: TUESDAY_RECURRING,
      exceptions,
      place: BANDUNG_MOSQUE,
      range: DECEMBER_WEEK_3,
    });
  }

  it("tanpa Perubahan semua Sesi berjalan biasa", () => {
    const occurrences = occurrenceWith([]);
    expect(occurrences.map((s) => [s.date, s.cancelled, s.changed])).toEqual([
      ["2026-12-15", false, false],
      ["2026-12-22", false, false],
      ["2026-12-29", false, false],
    ]);
  });

  it.each([
    {
      testCase: "libur hanya menandai Sesi itu",
      exceptions: [{ date: "2026-12-22", kind: "cancelled" }] satisfies Exception<string>[],
      expected: {
        cancelled: true,
        changed: true,
        startTime: "19:30",
        speakers: ["ust-a", "ust-b"],
      },
    },
    {
      testCase: "ganti Pemateri mengganti Pemateri efektif dan menyimpan Pemateri semula",
      exceptions: [
        { date: "2026-12-22", kind: "speaker_changed", speakers: ["ust-c"] },
      ] satisfies Exception<string>[],
      expected: {
        cancelled: false,
        changed: true,
        startTime: "19:30",
        speakers: ["ust-c"],
        originalSpeakers: ["ust-a", "ust-b"],
      },
    },
    {
      testCase: "ganti jam mengganti jam Sesi itu",
      exceptions: [
        { date: "2026-12-22", kind: "time_changed", time: "20:00" },
      ] satisfies Exception<string>[],
      expected: {
        cancelled: false,
        changed: true,
        startTime: "20:00",
        speakers: ["ust-a", "ust-b"],
      },
    },
    {
      testCase: "ganti Pemateri dan ganti jam pada Sesi yang sama",
      exceptions: [
        { date: "2026-12-22", kind: "time_changed", time: "16:00" },
        { date: "2026-12-22", kind: "speaker_changed", speakers: [] },
      ] satisfies Exception<string>[],
      expected: { cancelled: false, changed: true, startTime: "16:00", speakers: [] },
    },
  ])("$kasus", ({ exceptions, expected }) => {
    const [before, occurrence, after] = occurrenceWith(exceptions);
    expect(occurrence).toMatchObject({ date: "2026-12-22", ...expected });
    expect(occurrence?.exceptions).toEqual(exceptions);
    for (const other of [before, after]) {
      expect(other).toMatchObject({
        cancelled: false,
        changed: false,
        startTime: "19:30",
        speakers: ["ust-a", "ust-b"],
        exceptions: [],
      });
    }
  });

  it("ganti jam ikut menggeser waktu mulai absolut", () => {
    const occurrences = occurrenceWith([
      { date: "2026-12-22", kind: "time_changed", time: "20:00" },
    ]);
    expect(occurrences[1]?.start.toISOString()).toBe("2026-12-22T13:00:00.000Z");
  });

  it("Perubahan pada tanggal yang bukan Sesi diabaikan", () => {
    const occurrences = occurrenceWith([{ date: "2026-12-23", kind: "cancelled" }]);
    expect(occurrences.every((s) => !s.cancelled && !s.changed)).toBe(true);
  });

  it("kolom tambahan pada Perubahan (misal status) ikut dikembalikan", () => {
    const exception = { date: "2026-12-29", kind: "cancelled", status: "proposed" } as const;
    const occurrences = computeOccurrences({
      lecture: TUESDAY_RECURRING,
      exceptions: [exception],
      place: BANDUNG_MOSQUE,
      range: DECEMBER_WEEK_3,
    });
    expect(occurrences[2]?.exceptions[0]?.status).toBe("proposed");
  });
});

describe("hitungSesi: ba'da sholat", () => {
  const CITIES = {
    Bandung: { lat: -6.9147, lng: 107.6098, timeZone: "WIB" },
    Makassar: { lat: -5.1477, lng: 119.4327, timeZone: "WITA" },
    Jayapura: { lat: -2.5337, lng: 140.7181, timeZone: "WIT" },
  } satisfies Record<string, SchedulePlace>;

  // Acuan Kemenag 2026-12-15 (lihat sholat.test.ts) + 15 menit.
  it.each([
    { city: "Bandung", prayer: "maghrib", kemenagPlus15: "18:23", tolerance: 6 },
    { city: "Makassar", prayer: "maghrib", kemenagPlus15: "18:28", tolerance: 3 },
    { city: "Makassar", prayer: "isha", kemenagPlus15: "19:43", tolerance: 3 },
    { city: "Jayapura", prayer: "fajr", kemenagPlus15: "04:17", tolerance: 3 },
    { city: "Jayapura", prayer: "asr", kemenagPlus15: "15:16", tolerance: 3 },
  ] as const)(
    "ba'da $sholat di $kota = waktu sholat + 15 menit, ditandai perkiraan",
    ({ city, prayer, kemenagPlus15, tolerance }) => {
      const place = CITIES[city];
      const [occurrence] = computeOccurrences({
        lecture: lecture({ timing: { kind: "after_prayer", prayer } }),
        place,
        range: { from: "2026-12-15", until: "2026-12-15" },
      });
      const prayerTime = prayerSchedule(place, "2026-12-15")[prayer].at;

      expect(occurrence?.estimate).toBe(true);
      expect(occurrence?.start.getTime()).toBe(prayerTime.getTime() + 15 * 60_000);
      expect(Math.abs(minutes(occurrence!.startTime) - minutes(kemenagPlus15))).toBeLessThanOrEqual(
        tolerance,
      );
    },
  );

  it("perkiraan ba'da ikut bergeser mengikuti tanggal", () => {
    const occurrences = computeOccurrences({
      lecture: lecture({
        pattern: { kind: "weekly", days: ["monday"] },
        timing: { kind: "after_prayer", prayer: "maghrib" },
      }),
      place: CITIES.Makassar,
      range: { from: "2026-06-01", until: "2026-12-31" },
    });
    const time = new Set(occurrences.map((s) => s.startTime));
    expect(time.size).toBeGreaterThan(5);
  });

  it("ganti jam pada Kajian ba'da menjadi jam pasti, bukan perkiraan", () => {
    const [occurrence] = computeOccurrences({
      lecture: lecture({ timing: { kind: "after_prayer", prayer: "isha" } }),
      exceptions: [{ date: "2026-12-15", kind: "time_changed", time: "20:00" }],
      place: CITIES.Makassar,
      range: { from: "2026-12-15", until: "2026-12-15" },
    });
    expect(occurrence).toMatchObject({ startTime: "20:00", estimate: false });
    expect(occurrence?.start.toISOString()).toBe("2026-12-15T12:00:00.000Z");
  });
});

function minutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h! * 60 + m!;
}
