import { describe, expect, it } from "vitest";

import { bacaPoster, type HasilPoster, type PemateriDikenal } from "../src/index.ts";

const UAH = { id: "uah", nama: "Adi Hidayat", gelar: "Ustadz", alias: ["UAH"] };
const UAS = { id: "uas", nama: "Abdul Somad", gelar: "Ustadz", alias: ["UAS"] };
const DIKENAL: PemateriDikenal[] = [UAH, UAS];

const baca = (teks: string) => bacaPoster(teks, { hariIni: "2026-12-15", pemateri: DIKENAL });

const KOSONG: HasilPoster = {
  judul: null,
  pola: null,
  waktu: null,
  pemateri: [],
  tema: null,
  audiens: null,
  linkLive: null,
};

// Teks mirip keluaran tesseract untuk poster sungguhan: huruf kapital, baris pecah, sisa noise.
describe("bacaPoster: poster utuh", () => {
  it("Kajian Rutin mingguan dengan kitab", () => {
    const teks = `KAJIAN RUTIN AHAD PAGI
Masjid Al-Hidayah
Kitab: Riyadhus Shalihin
Bersama
Ustadz Dr. Adi Hidayat, Lc., M.A.
Setiap Ahad, Pukul 08.00 - 10.00 WIB
Terbuka untuk umum ikhwan & akhwat
Info: 0812-3456-7890`;
    expect(baca(teks)).toEqual({
      ...KOSONG,
      judul: { nilai: "Kajian Rutin Ahad Pagi", yakin: false },
      pola: { nilai: { jenis: "mingguan", hari: ["ahad"] }, yakin: true },
      waktu: { nilai: { jenis: "jam", jam: "08:00" }, yakin: true },
      pemateri: [{ nilai: { jenis: "ada", pemateri: UAH }, yakin: true }],
      tema: { nilai: "Riyadhus Shalihin", yakin: true },
    });
  });

  it("Tabligh Akbar sekali, ba'da Maghrib, dengan link live", () => {
    const teks = `TABLIGH AKBAR
“Menjemput Hidayah”
Bersama :
USTADZ ABDUL SOMAD, Lc., MA
Sabtu, 26 Desember 2026 / 15 Rajab 1448 H
Ba’da Maghrib s.d selesai
Masjid Raya Al-Falah
Live: youtube.com/@masjidalfalah`;
    expect(baca(teks)).toEqual({
      ...KOSONG,
      judul: { nilai: "Tabligh Akbar", yakin: false },
      pola: { nilai: { jenis: "sekali", tanggal: "2026-12-26" }, yakin: true },
      waktu: { nilai: { jenis: "bada", sholat: "maghrib" }, yakin: true },
      pemateri: [{ nilai: { jenis: "ada", pemateri: UAS }, yakin: true }],
      tema: { nilai: "Menjemput Hidayah", yakin: false },
      linkLive: { nilai: "https://youtube.com/@masjidalfalah", yakin: false },
    });
  });

  it("Kajian muslimah bulanan dengan Pemateri baru", () => {
    const teks = `Kajian Muslimah
Tema : Fiqih Wanita Sehari-hari
Ustadzah Halimah Alaydrus
Setiap Sabtu pekan ke-2 & ke-4
Pkl. 09.30 WITA
Khusus Muslimah`;
    expect(baca(teks)).toEqual({
      ...KOSONG,
      judul: { nilai: "Kajian Muslimah", yakin: false },
      pola: { nilai: { jenis: "bulanan", hari: "sabtu", pekanKe: [2, 4] }, yakin: true },
      waktu: { nilai: { jenis: "jam", jam: "09:30" }, yakin: true },
      pemateri: [
        { nilai: { jenis: "baru", nama: "Halimah Alaydrus", gelar: "Ustadzah" }, yakin: false },
      ],
      tema: { nilai: "Fiqih Wanita Sehari-hari", yakin: true },
      audiens: { nilai: "muslimah", yakin: true },
    });
  });

  it.each([
    { kasus: "noise OCR", teks: "~~ ,,. 1ll |I ;;\nAL - ..  ~\n|||" },
    { kasus: "teks kosong", teks: "" },
    { kasus: "teks bukan poster kajian", teks: "Dijual rumah 2 lantai\nHubungi 0812 3456 7890" },
  ])("$kasus → semua kolom kosong", ({ teks }) => {
    expect(baca(teks)).toEqual(KOSONG);
  });
});

describe("bacaPoster: audiens", () => {
  it.each([
    { teks: "Khusus Muslimah", audiens: "muslimah" },
    { teks: "KHUSUS AKHWAT", audiens: "muslimah" },
    { teks: "Khusus ibu-ibu", audiens: "muslimah" },
    { teks: "Khusus Ikhwan", audiens: "ikhwan" },
    { teks: "khusus laki-laki", audiens: "ikhwan" },
  ])("$teks → $audiens", ({ teks, audiens }) => {
    expect(baca(teks).audiens).toEqual({ nilai: audiens, yakin: true });
  });

  it.each(["Terbuka untuk umum", "Ikhwan & Akhwat", "Kajian Muslimah dan keluarga"])(
    "%s → audiens tidak diisi",
    (teks) => {
      expect(baca(teks).audiens).toBeNull();
    },
  );
});
