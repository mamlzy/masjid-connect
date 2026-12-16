import type { Hari } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { bacaPoster } from "../src/index.ts";

// Selasa. Tanggal poster tanpa tahun dibaca sebagai tanggal terdekat mulai hari ini.
const baca = (teks: string) => bacaPoster(teks, { hariIni: "2026-12-15" });

describe("bacaPoster: Kajian Rutin mingguan", () => {
  it.each<{ teks: string; hari: Hari[] }>([
    { teks: "Setiap Ahad pagi", hari: ["sunday"] },
    { teks: "Tiap hari Minggu", hari: ["sunday"] },
    { teks: "Rutin setiap Senin & Kamis", hari: ["monday", "thursday"] },
    { teks: "SETIAP SELASA DAN JUM'AT", hari: ["tuesday", "friday"] },
    { teks: "Kajian pekanan, tiap Rabu ba'da Isya", hari: ["wednesday"] },
    { teks: "setiap Kamis, Sabtu", hari: ["thursday", "saturday"] },
  ])("$teks → $hari", ({ teks, hari }) => {
    expect(baca(teks).pola).toEqual({ nilai: { kind: "weekly", days: hari }, yakin: true });
  });

  it("malam Jum'at berarti Kamis malam, ditandai kurang yakin", () => {
    expect(baca("Setiap malam Jum'at ba'da Isya").pola).toEqual({
      nilai: { kind: "weekly", days: ["thursday"] },
      yakin: false,
    });
  });

  it("nama hari tanpa 'setiap' dan tanpa tanggal dianggap mingguan, kurang yakin", () => {
    expect(baca("AHAD\nBa'da Subuh\nMasjid Raya").pola).toEqual({
      nilai: { kind: "weekly", days: ["sunday"] },
      yakin: false,
    });
  });
});

describe("bacaPoster: Kajian Rutin bulanan", () => {
  it.each([
    { teks: "Setiap Sabtu pekan ke-2", hari: "saturday", pekanKe: [2] },
    { teks: "Ahad pekan pertama & ketiga", hari: "sunday", pekanKe: [1, 3] },
    { teks: "Setiap Ahad ke-2 dan ke-4 tiap bulan", hari: "sunday", pekanKe: [2, 4] },
    { teks: "Sabtu minggu ke 1", hari: "saturday", pekanKe: [1] },
  ])("$teks → $hari pekan $pekanKe", ({ teks, hari, pekanKe }) => {
    expect(baca(teks).pola).toEqual({
      nilai: { kind: "monthly", day: hari, weeksOfMonth: pekanKe },
      yakin: true,
    });
  });

  it("pekan terakhir tidak sama dengan pekan ke-5: pekannya dikosongkan", () => {
    expect(baca("Tiap Jum'at pekan terakhir").pola).toEqual({
      nilai: { kind: "monthly", day: "friday", weeksOfMonth: [] },
      yakin: false,
    });
  });
});

describe("bacaPoster: Kajian Sekali dari tanggal Indonesia", () => {
  it.each([
    { teks: "Kamis, 24 Desember 2026", tanggal: "2026-12-24" },
    { teks: "AHAD, 27 DES 2026", tanggal: "2026-12-27" },
    { teks: "Sabtu, 2 Januari 2027", tanggal: "2027-01-02" },
    { teks: "Ahad 20/12/2026", tanggal: "2026-12-20" },
    { teks: "Minggu, 20-12-2026", tanggal: "2026-12-20" },
    { teks: "Hari/Tgl : Sabtu / 9 Jan 2027", tanggal: "2027-01-09" },
    { teks: "Ahad, 20 Desember", tanggal: "2026-12-20" },
    { teks: "Kamis, 7 Januari", tanggal: "2027-01-07" },
    { teks: "Ahad 1 Agt 2027", tanggal: "2027-08-01" },
    { teks: "Ahad, 27 Desember 2026 M / 7 Rajab 1448 H", tanggal: "2026-12-27" },
    { teks: "Tabligh Akbar\n31 Desember 2026", tanggal: "2026-12-31" },
  ])("$teks → $tanggal", ({ teks, tanggal }) => {
    expect(baca(teks).pola).toEqual({ nilai: { kind: "one_off", date: tanggal }, yakin: true });
  });

  it("nama hari yang tidak cocok dengan tanggalnya ditandai kurang yakin", () => {
    // 20 Desember 2026 jatuh pada Ahad.
    expect(baca("Sabtu, 20 Desember 2026").pola).toEqual({
      nilai: { kind: "one_off", date: "2026-12-20" },
      yakin: false,
    });
  });

  it("beberapa tanggal berbeda: ambil yang pertama, kurang yakin", () => {
    expect(baca("Sabtu-Ahad, 26 Desember 2026 & 27 Desember 2026").pola).toEqual({
      nilai: { kind: "one_off", date: "2026-12-26" },
      yakin: false,
    });
  });

  it("tanggal yang tidak ada tidak ditebak", () => {
    expect(baca("31 Februari 2027").pola).toBeNull();
  });
});

describe("bacaPoster: teks tanpa hari atau tanggal", () => {
  it.each([
    "Kajian Tafsir Ibnu Katsir",
    "Ikuti kajian minggu ini di Masjid Agung",
    "Jl. Senin Raya No. 12",
    "Bersama Ustadz Abdul Somad",
  ])("%s → pola kosong", (teks) => {
    expect(baca(teks).pola).toBeNull();
  });
});
