import { describe, expect, it } from "vitest";

import { readPoster } from "../src/index.ts";

const read = (text: string) => readPoster(text, { today: "2026-12-15" });

describe("bacaPoster: waktu ba'da sholat", () => {
  it.each([
    { text: "Ba'da Maghrib", prayer: "maghrib" },
    { text: "BA'DA MAGHRIB s.d. Isya", prayer: "maghrib" },
    { text: "bada magrib", prayer: "maghrib" },
    { text: "Ba’da Isya", prayer: "isha" },
    { text: "Ba`da Isya'", prayer: "isha" },
    { text: "Ba'dha Isyak", prayer: "isha" },
    { text: "Bakda Subuh", prayer: "fajr" },
    { text: "Ba'da Shubuh", prayer: "fajr" },
    { text: "ba'da sholat Dzuhur", prayer: "dhuhr" },
    { text: "Ba'da Zuhur", prayer: "dhuhr" },
    { text: "Ba'da Dhuhur", prayer: "dhuhr" },
    { text: "Ba'da Ashar", prayer: "asr" },
    { text: "Ba'da Asar", prayer: "asr" },
    { text: "Ba'da Sholat Magrib", prayer: "maghrib" },
    { text: "Selepas Maghrib", prayer: "maghrib" },
  ])("$teks → ba'da $sholat", ({ text, prayer }) => {
    expect(read(text).timing).toEqual({
      value: { kind: "after_prayer", prayer },
      confirmed: true,
    });
  });

  it("ba'da Jum'at menjadi ba'da Dzuhur yang ditandai kurang yakin", () => {
    expect(read("Ba'da sholat Jum'at").timing).toEqual({
      value: { kind: "after_prayer", prayer: "dhuhr" },
      confirmed: false,
    });
  });

  it("ba'da tanpa nama sholat yang dikenal tidak ditebak", () => {
    expect(read("Ba'da kajian pagi").timing).toBeNull();
    expect(read("Badai pasti berlalu, Maghrib nanti").timing).toBeNull();
  });
});

describe("bacaPoster: jam", () => {
  it.each([
    { text: "Pukul 19.30 WIB", time: "19:30" },
    { text: "Jam 19:30 - selesai", time: "19:30" },
    { text: "Pkl. 08.00 WITA s/d dzuhur", time: "08:00" },
    { text: "pukul 7.15", time: "07:15" },
    { text: "Pukul 09.00 pagi", time: "09:00" },
    { text: "Pukul 7 malam", time: "19:00" },
    { text: "jam 4 sore", time: "16:00" },
    { text: "Pukul 1 siang", time: "13:00" },
    { text: "PUKUL 16.00 - 17.30 WIT", time: "16:00" },
    { text: "08.30 - 11.30 WIB", time: "08:30" },
    { text: "Waktu : 20:00 WIB", time: "20:00" },
  ])("$teks → $jam", ({ text, time }) => {
    expect(read(text).timing).toEqual({ value: { kind: "fixed", time }, confirmed: true });
  });

  it("angka jam tanpa penanda apa pun ditandai kurang yakin", () => {
    expect(read("Ahad\n19.30\nMasjid Al-Ikhlas").timing).toEqual({
      value: { kind: "fixed", time: "19:30" },
      confirmed: false,
    });
  });

  it("dua jam mulai berbeda: ambil yang pertama, kurang yakin", () => {
    expect(read("Sesi 1 pukul 08.00\nSesi 2 pukul 13.00").timing).toEqual({
      value: { kind: "fixed", time: "08:00" },
      confirmed: false,
    });
  });

  it("ba'da yang disertai perkiraan jam tetap dibaca ba'da", () => {
    expect(read("Ba'da Maghrib (± pukul 18.15)").timing).toEqual({
      value: { kind: "after_prayer", prayer: "maghrib" },
      confirmed: false,
    });
  });

  it.each([
    { testCase: "tanggal bertitik", text: "Sabtu, 20.12.2026" },
    { testCase: "nominal rupiah", text: "Infaq Rp 10.000" },
    { testCase: "nomor HP", text: "CP: 0812.3456.7890" },
    { testCase: "jam tidak mungkin", text: "Pukul 25.70" },
    { testCase: "teks tanpa waktu", text: "Kajian Tafsir Al-Qur'an" },
  ])("$kasus tidak dibaca sebagai jam", ({ text }) => {
    expect(read(text).timing).toBeNull();
  });
});
