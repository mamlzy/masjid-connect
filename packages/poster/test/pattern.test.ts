import type { Day } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { readPoster } from "../src/index.ts";

// A Tuesday. Poster dates without a year are read as the nearest such date from today.
const read = (text: string) => readPoster(text, { today: "2026-12-15" });

describe("readPoster: weekly Recurring Lecture", () => {
  it.each<{ text: string; days: Day[] }>([
    { text: "Setiap Ahad pagi", days: ["sunday"] },
    { text: "Tiap hari Minggu", days: ["sunday"] },
    { text: "Rutin setiap Senin & Kamis", days: ["monday", "thursday"] },
    { text: "SETIAP SELASA DAN JUM'AT", days: ["tuesday", "friday"] },
    { text: "Kajian pekanan, tiap Rabu ba'da Isya", days: ["wednesday"] },
    { text: "setiap Kamis, Sabtu", days: ["thursday", "saturday"] },
  ])("$text → $days", ({ text, days }) => {
    expect(read(text).pattern).toEqual({ value: { kind: "weekly", days: days }, confirmed: true });
  });

  it("malam Jum'at means Thursday night, marked unconfirmed", () => {
    expect(read("Setiap malam Jum'at ba'da Isya").pattern).toEqual({
      value: { kind: "weekly", days: ["thursday"] },
      confirmed: false,
    });
  });

  it("a day name without 'setiap' and without a date is treated as weekly, unconfirmed", () => {
    expect(read("AHAD\nBa'da Subuh\nMasjid Raya").pattern).toEqual({
      value: { kind: "weekly", days: ["sunday"] },
      confirmed: false,
    });
  });
});

describe("readPoster: monthly Recurring Lecture", () => {
  it.each([
    { text: "Setiap Sabtu pekan ke-2", day: "saturday", weeksOfMonth: [2] },
    { text: "Ahad pekan pertama & ketiga", day: "sunday", weeksOfMonth: [1, 3] },
    { text: "Setiap Ahad ke-2 dan ke-4 tiap bulan", day: "sunday", weeksOfMonth: [2, 4] },
    { text: "Sabtu minggu ke 1", day: "saturday", weeksOfMonth: [1] },
  ])("$text → $day week $weeksOfMonth", ({ text, day, weeksOfMonth }) => {
    expect(read(text).pattern).toEqual({
      value: { kind: "monthly", day, weeksOfMonth },
      confirmed: true,
    });
  });

  it("the last week is not the same as the 5th week: the weeks are left empty", () => {
    expect(read("Tiap Jum'at pekan terakhir").pattern).toEqual({
      value: { kind: "monthly", day: "friday", weeksOfMonth: [] },
      confirmed: false,
    });
  });
});

describe("readPoster: One-off Lecture from an Indonesian date", () => {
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
  ])("$text → $date", ({ text, date }) => {
    expect(read(text).pattern).toEqual({ value: { kind: "one_off", date }, confirmed: true });
  });

  it("a day name that does not match its date is marked unconfirmed", () => {
    // 20 December 2026 is a Sunday.
    expect(read("Sabtu, 20 Desember 2026").pattern).toEqual({
      value: { kind: "one_off", date: "2026-12-20" },
      confirmed: false,
    });
  });

  it("several different dates: take the first, unconfirmed", () => {
    expect(read("Sabtu-Ahad, 26 Desember 2026 & 27 Desember 2026").pattern).toEqual({
      value: { kind: "one_off", date: "2026-12-26" },
      confirmed: false,
    });
  });

  it("a nonexistent date is not guessed", () => {
    expect(read("31 Februari 2027").pattern).toBeNull();
  });
});

describe("readPoster: text without a day or date", () => {
  it.each([
    "Kajian Tafsir Ibnu Katsir",
    "Ikuti kajian minggu ini di Masjid Agung",
    "Jl. Senin Raya No. 12",
    "Bersama Ustadz Abdul Somad",
  ])("%s → no pattern", (text) => {
    expect(read(text).pattern).toBeNull();
  });
});
