import { describe, expect, it } from "vitest";

import {
  jadwalSholat,
  sholatBerikutnya,
  type NamaSholat,
  type TempatJadwal,
} from "../src/index.ts";

const KOTA = {
  Jakarta: { lat: -6.1754, lng: 106.8272, zonaWaktu: "WIB" },
  Bandung: { lat: -6.9147, lng: 107.6098, zonaWaktu: "WIB" },
  Makassar: { lat: -5.1477, lng: 119.4327, zonaWaktu: "WITA" },
  Jayapura: { lat: -2.5337, lng: 140.7181, zonaWaktu: "WIT" },
} satisfies Record<string, TempatJadwal>;

type Acuan = Record<NamaSholat, string>;

// Acuan Kemenag (Bimas Islam), diambil lewat api.myquran.com pada 2026-12-15.
const ACUAN_KEMENAG: { kota: keyof typeof KOTA; tanggal: string; jadwal: Acuan }[] = [
  {
    kota: "Jakarta",
    tanggal: "2026-12-15",
    jadwal: { subuh: "04:10", dzuhur: "11:51", ashar: "15:17", maghrib: "18:05", isya: "19:21" },
  },
  {
    kota: "Jakarta",
    tanggal: "2026-06-15",
    jadwal: { subuh: "04:39", dzuhur: "11:57", ashar: "15:18", maghrib: "17:49", isya: "19:04" },
  },
  {
    kota: "Bandung",
    tanggal: "2026-12-15",
    jadwal: { subuh: "04:06", dzuhur: "11:48", ashar: "15:14", maghrib: "18:08", isya: "19:19" },
  },
  {
    kota: "Bandung",
    tanggal: "2026-06-15",
    jadwal: { subuh: "04:37", dzuhur: "11:54", ashar: "15:14", maghrib: "17:49", isya: "18:59" },
  },
  {
    kota: "Makassar",
    tanggal: "2026-12-15",
    jadwal: { subuh: "04:22", dzuhur: "12:01", ashar: "15:27", maghrib: "18:13", isya: "19:28" },
  },
  {
    kota: "Makassar",
    tanggal: "2026-06-15",
    jadwal: { subuh: "04:47", dzuhur: "12:06", ashar: "15:28", maghrib: "18:01", isya: "19:15" },
  },
  {
    kota: "Jayapura",
    tanggal: "2026-12-15",
    jadwal: { subuh: "04:02", dzuhur: "11:36", ashar: "15:01", maghrib: "17:43", isya: "18:58" },
  },
  {
    kota: "Jayapura",
    tanggal: "2026-06-15",
    jadwal: { subuh: "04:17", dzuhur: "11:41", ashar: "15:05", maghrib: "17:40", isya: "18:54" },
  },
];

const TOLERANSI_MENIT = 3;

// Kemenag mengoreksi Maghrib dengan ketinggian kota. Bandung ±700 m dpl, sehingga Maghrib
// Kemenag ±5 menit lebih lambat. Tempat tidak menyimpan ketinggian, jadi selisih ini diterima.
const TOLERANSI_KHUSUS: Partial<Record<`${keyof typeof KOTA}.${NamaSholat}`, number>> = {
  "Bandung.maghrib": 6,
};

function menit(jam: string): number {
  const [h, m] = jam.split(":").map(Number);
  return h! * 60 + m!;
}

describe("jadwalSholat", () => {
  it.each(ACUAN_KEMENAG)("$kota $tanggal mendekati acuan Kemenag", ({ kota, tanggal, jadwal }) => {
    const hasil = jadwalSholat(KOTA[kota], tanggal);
    for (const [nama, jamAcuan] of Object.entries(jadwal) as [NamaSholat, string][]) {
      const selisih = Math.abs(menit(hasil[nama].jam) - menit(jamAcuan));
      const toleransi = TOLERANSI_KHUSUS[`${kota}.${nama}`] ?? TOLERANSI_MENIT;
      expect(selisih, `${nama}: ${hasil[nama].jam} vs Kemenag ${jamAcuan}`).toBeLessThanOrEqual(
        toleransi,
      );
    }
  });

  it("jam lokal dan waktu absolut saling cocok dengan zona Tempat", () => {
    const { maghrib } = jadwalSholat(KOTA.Makassar, "2026-12-15");
    const lokal = new Date(maghrib.waktu.getTime() + 8 * 3_600_000).toISOString().slice(11, 16);
    expect(lokal).toBe(maghrib.jam);
    expect(maghrib.waktu.toISOString().slice(0, 10)).toBe("2026-12-15");
  });
});

describe("sholatBerikutnya", () => {
  // Acuan Kemenag Jakarta 2026-12-15: Isya 19:21, Subuh 16 Des sekitar 04:10.
  it.each([
    { sekarang: "2026-12-15T03:00:00+07:00", sholat: "subuh", tanggal: "2026-12-15" },
    { sekarang: "2026-12-15T12:30:00+07:00", sholat: "ashar", tanggal: "2026-12-15" },
    { sekarang: "2026-12-15T19:00:00+07:00", sholat: "isya", tanggal: "2026-12-15" },
    { sekarang: "2026-12-15T20:00:00+07:00", sholat: "subuh", tanggal: "2026-12-16" },
  ] as const)("Jakarta pukul $sekarang: $sholat $tanggal", ({ sekarang, sholat, tanggal }) => {
    const hasil = sholatBerikutnya(KOTA.Jakarta, new Date(sekarang));
    expect(hasil.sholat).toBe(sholat);
    expect(hasil.tanggal).toBe(tanggal);
    expect(hasil.waktu.getTime()).toBeGreaterThan(new Date(sekarang).getTime());
  });

  it("memakai tanggal lokal Tempat, bukan tanggal runtime", () => {
    // 23:30 WIB 15 Des = 00:30 WITA 16 Des: Subuh berikutnya di Makassar jatuh pada 16 Des.
    const hasil = sholatBerikutnya(KOTA.Makassar, new Date("2026-12-15T23:30:00+07:00"));
    expect(hasil).toMatchObject({ sholat: "subuh", tanggal: "2026-12-16" });
  });
});
