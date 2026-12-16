import { describe, expect, it } from "vitest";

import {
  hitungSesi,
  jadwalSholat,
  type Kajian,
  type Perubahan,
  type TempatJadwal,
} from "../src/index.ts";

const MASJID_BANDUNG: TempatJadwal = { lat: -6.9218, lng: 107.6071, zonaWaktu: "WIB" };

function kajian(overrides: Partial<Kajian<string>> = {}): Kajian<string> {
  return {
    pola: { kind: "weekly", days: ["tuesday"] },
    waktu: { kind: "fixed", time: "19:30" },
    pemateri: ["ust-a"],
    ...overrides,
  };
}

describe("hitungSesi: pola mingguan", () => {
  it.each([
    {
      kasus: "satu hari: Selasa di Desember 2026",
      hari: ["tuesday"] as const,
      dari: "2026-12-01",
      sampai: "2026-12-31",
      tanggal: ["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22", "2026-12-29"],
    },
    {
      kasus: "beberapa hari dalam sepekan, urut tanggal",
      hari: ["thursday", "monday"] as const,
      dari: "2026-12-14",
      sampai: "2026-12-20",
      tanggal: ["2026-12-14", "2026-12-17"],
    },
    {
      kasus: "Ahad di batas rentang ikut dihitung",
      hari: ["sunday"] as const,
      dari: "2026-12-13",
      sampai: "2026-12-20",
      tanggal: ["2026-12-13", "2026-12-20"],
    },
    {
      kasus: "rentang yang melewati pergantian tahun",
      hari: ["friday"] as const,
      dari: "2026-12-28",
      sampai: "2027-01-10",
      tanggal: ["2027-01-01", "2027-01-08"],
    },
    {
      kasus: "tidak ada hari itu dalam rentang",
      hari: ["wednesday"] as const,
      dari: "2026-12-17",
      sampai: "2026-12-22",
      tanggal: [],
    },
  ])("$kasus", ({ hari, dari, sampai, tanggal }) => {
    const sesi = hitungSesi({
      kajian: kajian({ pola: { kind: "weekly", days: [...hari] } }),
      tempat: MASJID_BANDUNG,
      rentang: { dari, sampai },
    });
    expect(sesi.map((s) => s.tanggal)).toEqual(tanggal);
  });

  it("Sesi berjam pasti memakai jam lokal Tempat, tidak ditandai perkiraan", () => {
    const [sesi] = hitungSesi({
      kajian: kajian(),
      tempat: MASJID_BANDUNG,
      rentang: { dari: "2026-12-15", sampai: "2026-12-15" },
    });
    expect(sesi).toMatchObject({
      tanggal: "2026-12-15",
      hari: "tuesday",
      jamMulai: "19:30",
      perkiraan: false,
      pemateri: ["ust-a"],
      libur: false,
    });
    expect(sesi?.mulai.toISOString()).toBe("2026-12-15T12:30:00.000Z");
  });
});

describe("hitungSesi: pola bulanan pekan ke-N", () => {
  it.each([
    {
      kasus: "Sabtu pekan ke-1 dan ke-3 (Desember 2026)",
      hari: "saturday" as const,
      pekanKe: [1, 3],
      dari: "2026-12-01",
      sampai: "2026-12-31",
      tanggal: ["2026-12-05", "2026-12-19"],
    },
    {
      // 1 Desember 2026 jatuh hari Selasa, jadi Senin pertama adalah tanggal 7,
      // bukan Senin di "minggu pertama" kalender.
      kasus: "kemunculan ke-N hari itu, bukan baris ke-N kalender",
      hari: "monday" as const,
      pekanKe: [1],
      dari: "2026-12-01",
      sampai: "2026-12-31",
      tanggal: ["2026-12-07"],
    },
    {
      kasus: "pekan ke-5 hanya di bulan yang punya 5 kemunculan",
      hari: "tuesday" as const,
      pekanKe: [5],
      dari: "2026-12-01",
      sampai: "2027-03-31",
      // Selasa ke-5: Desember 2026 (29) dan Maret 2027 (30). Januari dan Februari 2027 tidak punya.
      tanggal: ["2026-12-29", "2027-03-30"],
    },
    {
      kasus: "rentang di tengah bulan tetap menghitung dari awal bulan",
      hari: "sunday" as const,
      pekanKe: [2, 4],
      dari: "2026-12-10",
      sampai: "2027-01-15",
      tanggal: ["2026-12-13", "2026-12-27", "2027-01-10"],
    },
  ])("$kasus", ({ hari, pekanKe, dari, sampai, tanggal }) => {
    const sesi = hitungSesi({
      kajian: kajian({ pola: { kind: "monthly", day: hari, weeksOfMonth: pekanKe } }),
      tempat: MASJID_BANDUNG,
      rentang: { dari, sampai },
    });
    expect(sesi.map((s) => s.tanggal)).toEqual(tanggal);
  });
});

describe("hitungSesi: Kajian Sekali", () => {
  it.each([
    {
      kasus: "tanggal di dalam rentang",
      dari: "2026-12-01",
      sampai: "2026-12-31",
      tanggal: ["2026-12-20"],
    },
    {
      kasus: "tanggal di ujung rentang",
      dari: "2026-12-20",
      sampai: "2026-12-20",
      tanggal: ["2026-12-20"],
    },
    { kasus: "tanggal di luar rentang", dari: "2026-12-21", sampai: "2027-01-31", tanggal: [] },
  ])("$kasus", ({ dari, sampai, tanggal }) => {
    const sesi = hitungSesi({
      kajian: kajian({ pola: { kind: "one_off", date: "2026-12-20" } }),
      tempat: MASJID_BANDUNG,
      rentang: { dari, sampai },
    });
    expect(sesi.map((s) => s.tanggal)).toEqual(tanggal);
  });
});

describe("hitungSesi: Perubahan", () => {
  const DESEMBER_PEKAN_3 = { dari: "2026-12-14", sampai: "2026-12-31" };
  const SELASA_RUTIN = kajian({
    pola: { kind: "weekly", days: ["tuesday"] },
    waktu: { kind: "fixed", time: "19:30" },
    pemateri: ["ust-a", "ust-b"],
  });

  function sesiDengan(perubahan: Perubahan<string>[]) {
    return hitungSesi({
      kajian: SELASA_RUTIN,
      perubahan,
      tempat: MASJID_BANDUNG,
      rentang: DESEMBER_PEKAN_3,
    });
  }

  it("tanpa Perubahan semua Sesi berjalan biasa", () => {
    const sesi = sesiDengan([]);
    expect(sesi.map((s) => [s.tanggal, s.libur, s.berubah])).toEqual([
      ["2026-12-15", false, false],
      ["2026-12-22", false, false],
      ["2026-12-29", false, false],
    ]);
  });

  it.each([
    {
      kasus: "libur hanya menandai Sesi itu",
      perubahan: [{ tanggal: "2026-12-22", kind: "cancelled" }] satisfies Perubahan<string>[],
      diharapkan: { libur: true, berubah: true, jamMulai: "19:30", pemateri: ["ust-a", "ust-b"] },
    },
    {
      kasus: "ganti Pemateri mengganti Pemateri efektif dan menyimpan Pemateri semula",
      perubahan: [
        { tanggal: "2026-12-22", kind: "speaker_changed", pemateri: ["ust-c"] },
      ] satisfies Perubahan<string>[],
      diharapkan: {
        libur: false,
        berubah: true,
        jamMulai: "19:30",
        pemateri: ["ust-c"],
        pemateriSemula: ["ust-a", "ust-b"],
      },
    },
    {
      kasus: "ganti jam mengganti jam Sesi itu",
      perubahan: [
        { tanggal: "2026-12-22", kind: "time_changed", jam: "20:00" },
      ] satisfies Perubahan<string>[],
      diharapkan: { libur: false, berubah: true, jamMulai: "20:00", pemateri: ["ust-a", "ust-b"] },
    },
    {
      kasus: "ganti Pemateri dan ganti jam pada Sesi yang sama",
      perubahan: [
        { tanggal: "2026-12-22", kind: "time_changed", jam: "16:00" },
        { tanggal: "2026-12-22", kind: "speaker_changed", pemateri: [] },
      ] satisfies Perubahan<string>[],
      diharapkan: { libur: false, berubah: true, jamMulai: "16:00", pemateri: [] },
    },
  ])("$kasus", ({ perubahan, diharapkan }) => {
    const [sebelum, sesi, sesudah] = sesiDengan(perubahan);
    expect(sesi).toMatchObject({ tanggal: "2026-12-22", ...diharapkan });
    expect(sesi?.perubahan).toEqual(perubahan);
    for (const lain of [sebelum, sesudah]) {
      expect(lain).toMatchObject({
        libur: false,
        berubah: false,
        jamMulai: "19:30",
        pemateri: ["ust-a", "ust-b"],
        perubahan: [],
      });
    }
  });

  it("ganti jam ikut menggeser waktu mulai absolut", () => {
    const sesi = sesiDengan([{ tanggal: "2026-12-22", kind: "time_changed", jam: "20:00" }]);
    expect(sesi[1]?.mulai.toISOString()).toBe("2026-12-22T13:00:00.000Z");
  });

  it("Perubahan pada tanggal yang bukan Sesi diabaikan", () => {
    const sesi = sesiDengan([{ tanggal: "2026-12-23", kind: "cancelled" }]);
    expect(sesi.every((s) => !s.libur && !s.berubah)).toBe(true);
  });

  it("kolom tambahan pada Perubahan (misal status) ikut dikembalikan", () => {
    const perubahan = { tanggal: "2026-12-29", kind: "cancelled", status: "proposed" } as const;
    const sesi = hitungSesi({
      kajian: SELASA_RUTIN,
      perubahan: [perubahan],
      tempat: MASJID_BANDUNG,
      rentang: DESEMBER_PEKAN_3,
    });
    expect(sesi[2]?.perubahan[0]?.status).toBe("proposed");
  });
});

describe("hitungSesi: ba'da sholat", () => {
  const KOTA = {
    Bandung: { lat: -6.9147, lng: 107.6098, zonaWaktu: "WIB" },
    Makassar: { lat: -5.1477, lng: 119.4327, zonaWaktu: "WITA" },
    Jayapura: { lat: -2.5337, lng: 140.7181, zonaWaktu: "WIT" },
  } satisfies Record<string, TempatJadwal>;

  // Acuan Kemenag 2026-12-15 (lihat sholat.test.ts) + 15 menit.
  it.each([
    { kota: "Bandung", sholat: "maghrib", kemenagPlus15: "18:23", toleransi: 6 },
    { kota: "Makassar", sholat: "maghrib", kemenagPlus15: "18:28", toleransi: 3 },
    { kota: "Makassar", sholat: "isha", kemenagPlus15: "19:43", toleransi: 3 },
    { kota: "Jayapura", sholat: "fajr", kemenagPlus15: "04:17", toleransi: 3 },
    { kota: "Jayapura", sholat: "asr", kemenagPlus15: "15:16", toleransi: 3 },
  ] as const)(
    "ba'da $sholat di $kota = waktu sholat + 15 menit, ditandai perkiraan",
    ({ kota, sholat, kemenagPlus15, toleransi }) => {
      const tempat = KOTA[kota];
      const [sesi] = hitungSesi({
        kajian: kajian({ waktu: { kind: "after_prayer", prayer: sholat } }),
        tempat,
        rentang: { dari: "2026-12-15", sampai: "2026-12-15" },
      });
      const waktuSholat = jadwalSholat(tempat, "2026-12-15")[sholat].waktu;

      expect(sesi?.perkiraan).toBe(true);
      expect(sesi?.mulai.getTime()).toBe(waktuSholat.getTime() + 15 * 60_000);
      expect(Math.abs(menit(sesi!.jamMulai) - menit(kemenagPlus15))).toBeLessThanOrEqual(toleransi);
    },
  );

  it("perkiraan ba'da ikut bergeser mengikuti tanggal", () => {
    const sesi = hitungSesi({
      kajian: kajian({
        pola: { kind: "weekly", days: ["monday"] },
        waktu: { kind: "after_prayer", prayer: "maghrib" },
      }),
      tempat: KOTA.Makassar,
      rentang: { dari: "2026-06-01", sampai: "2026-12-31" },
    });
    const jam = new Set(sesi.map((s) => s.jamMulai));
    expect(jam.size).toBeGreaterThan(5);
  });

  it("ganti jam pada Kajian ba'da menjadi jam pasti, bukan perkiraan", () => {
    const [sesi] = hitungSesi({
      kajian: kajian({ waktu: { kind: "after_prayer", prayer: "isha" } }),
      perubahan: [{ tanggal: "2026-12-15", kind: "time_changed", jam: "20:00" }],
      tempat: KOTA.Makassar,
      rentang: { dari: "2026-12-15", sampai: "2026-12-15" },
    });
    expect(sesi).toMatchObject({ jamMulai: "20:00", perkiraan: false });
    expect(sesi?.mulai.toISOString()).toBe("2026-12-15T12:00:00.000Z");
  });
});

function menit(jam: string): number {
  const [h, m] = jam.split(":").map(Number);
  return h! * 60 + m!;
}
