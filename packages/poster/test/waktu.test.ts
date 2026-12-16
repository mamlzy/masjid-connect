import { describe, expect, it } from "vitest";

import { bacaPoster } from "../src/index.ts";

const baca = (teks: string) => bacaPoster(teks, { hariIni: "2026-12-15" });

describe("bacaPoster: waktu ba'da sholat", () => {
  it.each([
    { teks: "Ba'da Maghrib", sholat: "maghrib" },
    { teks: "BA'DA MAGHRIB s.d. Isya", sholat: "maghrib" },
    { teks: "bada magrib", sholat: "maghrib" },
    { teks: "Ba’da Isya", sholat: "isha" },
    { teks: "Ba`da Isya'", sholat: "isha" },
    { teks: "Ba'dha Isyak", sholat: "isha" },
    { teks: "Bakda Subuh", sholat: "fajr" },
    { teks: "Ba'da Shubuh", sholat: "fajr" },
    { teks: "ba'da sholat Dzuhur", sholat: "dhuhr" },
    { teks: "Ba'da Zuhur", sholat: "dhuhr" },
    { teks: "Ba'da Dhuhur", sholat: "dhuhr" },
    { teks: "Ba'da Ashar", sholat: "asr" },
    { teks: "Ba'da Asar", sholat: "asr" },
    { teks: "Ba'da Sholat Magrib", sholat: "maghrib" },
    { teks: "Selepas Maghrib", sholat: "maghrib" },
  ])("$teks → ba'da $sholat", ({ teks, sholat }) => {
    expect(baca(teks).waktu).toEqual({
      nilai: { kind: "after_prayer", prayer: sholat },
      yakin: true,
    });
  });

  it("ba'da Jum'at menjadi ba'da Dzuhur yang ditandai kurang yakin", () => {
    expect(baca("Ba'da sholat Jum'at").waktu).toEqual({
      nilai: { kind: "after_prayer", prayer: "dhuhr" },
      yakin: false,
    });
  });

  it("ba'da tanpa nama sholat yang dikenal tidak ditebak", () => {
    expect(baca("Ba'da kajian pagi").waktu).toBeNull();
    expect(baca("Badai pasti berlalu, Maghrib nanti").waktu).toBeNull();
  });
});

describe("bacaPoster: jam", () => {
  it.each([
    { teks: "Pukul 19.30 WIB", jam: "19:30" },
    { teks: "Jam 19:30 - selesai", jam: "19:30" },
    { teks: "Pkl. 08.00 WITA s/d dzuhur", jam: "08:00" },
    { teks: "pukul 7.15", jam: "07:15" },
    { teks: "Pukul 09.00 pagi", jam: "09:00" },
    { teks: "Pukul 7 malam", jam: "19:00" },
    { teks: "jam 4 sore", jam: "16:00" },
    { teks: "Pukul 1 siang", jam: "13:00" },
    { teks: "PUKUL 16.00 - 17.30 WIT", jam: "16:00" },
    { teks: "08.30 - 11.30 WIB", jam: "08:30" },
    { teks: "Waktu : 20:00 WIB", jam: "20:00" },
  ])("$teks → $jam", ({ teks, jam }) => {
    expect(baca(teks).waktu).toEqual({ nilai: { kind: "fixed", time: jam }, yakin: true });
  });

  it("angka jam tanpa penanda apa pun ditandai kurang yakin", () => {
    expect(baca("Ahad\n19.30\nMasjid Al-Ikhlas").waktu).toEqual({
      nilai: { kind: "fixed", time: "19:30" },
      yakin: false,
    });
  });

  it("dua jam mulai berbeda: ambil yang pertama, kurang yakin", () => {
    expect(baca("Sesi 1 pukul 08.00\nSesi 2 pukul 13.00").waktu).toEqual({
      nilai: { kind: "fixed", time: "08:00" },
      yakin: false,
    });
  });

  it("ba'da yang disertai perkiraan jam tetap dibaca ba'da", () => {
    expect(baca("Ba'da Maghrib (± pukul 18.15)").waktu).toEqual({
      nilai: { kind: "after_prayer", prayer: "maghrib" },
      yakin: false,
    });
  });

  it.each([
    { kasus: "tanggal bertitik", teks: "Sabtu, 20.12.2026" },
    { kasus: "nominal rupiah", teks: "Infaq Rp 10.000" },
    { kasus: "nomor HP", teks: "CP: 0812.3456.7890" },
    { kasus: "jam tidak mungkin", teks: "Pukul 25.70" },
    { kasus: "teks tanpa waktu", teks: "Kajian Tafsir Al-Qur'an" },
  ])("$kasus tidak dibaca sebagai jam", ({ teks }) => {
    expect(baca(teks).waktu).toBeNull();
  });
});
