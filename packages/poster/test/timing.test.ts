import { describe, expect, it } from "vitest";

import { readPoster } from "../src/index.ts";

const read = (text: string) => readPoster(text, { today: "2026-12-15" });

describe("readPoster: ba'da sholat time", () => {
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
  ])("$text → ba'da $prayer", ({ text, prayer }) => {
    expect(read(text).timing).toEqual({
      value: { kind: "after_prayer", prayer },
      confirmed: true,
    });
  });

  it("ba'da Jum'at becomes ba'da Dzuhur, marked unconfirmed", () => {
    expect(read("Ba'da sholat Jum'at").timing).toEqual({
      value: { kind: "after_prayer", prayer: "dhuhr" },
      confirmed: false,
    });
  });

  it("ba'da without a known prayer name is not guessed", () => {
    expect(read("Ba'da kajian pagi").timing).toBeNull();
    expect(read("Badai pasti berlalu, Maghrib nanti").timing).toBeNull();
  });
});

describe("readPoster: clock time", () => {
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
  ])("$text → $time", ({ text, time }) => {
    expect(read(text).timing).toEqual({ value: { kind: "fixed", time }, confirmed: true });
  });

  it("a time without any marker is marked unconfirmed", () => {
    expect(read("Ahad\n19.30\nMasjid Al-Ikhlas").timing).toEqual({
      value: { kind: "fixed", time: "19:30" },
      confirmed: false,
    });
  });

  it("two different start times: take the first, unconfirmed", () => {
    expect(read("Sesi 1 pukul 08.00\nSesi 2 pukul 13.00").timing).toEqual({
      value: { kind: "fixed", time: "08:00" },
      confirmed: false,
    });
  });

  it("ba'da with an approximate time is still read as ba'da", () => {
    expect(read("Ba'da Maghrib (± pukul 18.15)").timing).toEqual({
      value: { kind: "after_prayer", prayer: "maghrib" },
      confirmed: false,
    });
  });

  it.each([
    { testCase: "dotted date", text: "Sabtu, 20.12.2026" },
    { testCase: "rupiah amount", text: "Infaq Rp 10.000" },
    { testCase: "phone number", text: "CP: 0812.3456.7890" },
    { testCase: "impossible time", text: "Pukul 25.70" },
    { testCase: "text without a time", text: "Kajian Tafsir Al-Qur'an" },
  ])("$testCase is not read as a time", ({ text }) => {
    expect(read(text).timing).toBeNull();
  });
});
