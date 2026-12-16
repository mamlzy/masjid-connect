import type { Day } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { readPoster } from "../src/index.ts";

// Selasa. Tanggal poster tanpa tahun dibaca sebagai tanggal terdekat mulai hari ini.
const read = (text: string) => readPoster(text, { today: "2026-12-15" });

describe("bacaPoster: Kajian Rutin mingguan", () => {
  it.each<{ text: string; days: Day[] }>([
    { text: "Setiap Ahad pagi", days: ["sunday"] },
    { text: "Tiap hari Minggu", days: ["sunday"] },
    { text: "Rutin setiap Senin & Kamis", days: ["monday", "thursday"] },
    { text: "SETIAP SELASA DAN JUM'AT", days: ["tuesday", "friday"] },
    { text: "Kajian pekanan, tiap Rabu ba'da Isya", days: ["wednesday"] },
    { text: "setiap Kamis, Sabtu", days: ["thursday", "saturday"] },
  ])("$teks → $hari", ({ text, days }) => {
    expect(read(text).pattern).toEqual({ value: { kind: "weekly", days: days }, confirmed: true });
  });

  it("malam Jum'at berarti Kamis malam, ditandai kurang yakin", () => {
    expect(read("Setiap malam Jum'at ba'da Isya").pattern).toEqual({
      value: { kind: "weekly", days: ["thursday"] },
      confirmed: false,
    });
  });

  it("nama hari tanpa 'setiap' dan tanpa tanggal dianggap mingguan, kurang yakin", () => {
    expect(read("AHAD\nBa'da Subuh\nMasjid Raya").pattern).toEqual({
      value: { kind: "weekly", days: ["sunday"] },
      confirmed: false,
    });
  });
});

describe("bacaPoster: Kajian Rutin bulanan", () => {
  it.each([
    { text: "Setiap Sabtu pekan ke-2", day: "saturday", weeksOfMonth: [2] },
    { text: "Ahad pekan pertama & ketiga", day: "sunday", weeksOfMonth: [1, 3] },
    { text: "Setiap Ahad ke-2 dan ke-4 tiap bulan", day: "sunday", weeksOfMonth: [2, 4] },
    { text: "Sabtu minggu ke 1", day: "saturday", weeksOfMonth: [1] },
  ])("$teks → $hari pekan $pekanKe", ({ text, day, weeksOfMonth }) => {
    expect(read(text).pattern).toEqual({
      value: { kind: "monthly", day, weeksOfMonth },
      confirmed: true,
    });
  });

  it("pekan terakhir tidak sama dengan pekan ke-5: pekannya dikosongkan", () => {
    expect(read("Tiap Jum'at pekan terakhir").pattern).toEqual({
      value: { kind: "monthly", day: "friday", weeksOfMonth: [] },
      confirmed: false,
    });
  });
});

describe("bacaPoster: Kajian Sekali dari tanggal Indonesia", () => {
  it.each([
    { text: "Kamis, 24 Desember 2026", date: "2026-12-24" },
    { text: "AHAD, 27 DES 2026", date: "2026-12-27" },
    { text: "Sabtu, 2 Januari 2027", date: "2027-01-02" },
    { text: "Ahad 20/12/2026", date: "2026-12-20" },
    { text: "Minggu, 20-12-2026", date: "2026-12-20" },
    { text: "Hari/Tgl : Sabtu / 9 Jan 2027", date: "2027-01-09" },
    { text: "Ahad, 20 Desember", date: "2026-12-20" },
    { text: "Kamis, 7 Januari", date: "2027-01-07" },
    { text: "Ahad 1 Agt 2027", date: "2027-08-01" },
    { text: "Ahad, 27 Desember 2026 M / 7 Rajab 1448 H", date: "2026-12-27" },
    { text: "Tabligh Akbar\n31 Desember 2026", date: "2026-12-31" },
  ])("$teks → $tanggal", ({ text, date }) => {
    expect(read(text).pattern).toEqual({ value: { kind: "one_off", date }, confirmed: true });
  });

  it("nama hari yang tidak cocok dengan tanggalnya ditandai kurang yakin", () => {
    // 20 Desember 2026 jatuh pada Ahad.
    expect(read("Sabtu, 20 Desember 2026").pattern).toEqual({
      value: { kind: "one_off", date: "2026-12-20" },
      confirmed: false,
    });
  });

  it("beberapa tanggal berbeda: ambil yang pertama, kurang yakin", () => {
    expect(read("Sabtu-Ahad, 26 Desember 2026 & 27 Desember 2026").pattern).toEqual({
      value: { kind: "one_off", date: "2026-12-26" },
      confirmed: false,
    });
  });

  it("tanggal yang tidak ada tidak ditebak", () => {
    expect(read("31 Februari 2027").pattern).toBeNull();
  });
});

describe("bacaPoster: teks tanpa hari atau tanggal", () => {
  it.each([
    "Kajian Tafsir Ibnu Katsir",
    "Ikuti kajian minggu ini di Masjid Agung",
    "Jl. Senin Raya No. 12",
    "Bersama Ustadz Abdul Somad",
  ])("%s → pola kosong", (text) => {
    expect(read(text).pattern).toBeNull();
  });
});
