import { describe, expect, it } from "vitest";

import { bacaPoster, calonPemateri, type PemateriDikenal } from "../src/index.ts";

const UAH = { id: "uah", nama: "Adi Hidayat", gelar: "Ustadz", alias: ["UAH"] };
const UAS = { id: "uas", nama: "Abdul Somad", gelar: "Ustadz", alias: ["UAS", "Ustadz Somad"] };
const KHALID = { id: "khalid", nama: "Khalid Basalamah", gelar: "Ustadz", alias: [] };
const SYAFIQ = { id: "syafiq", nama: "Syafiq Riza Basalamah", gelar: "Ustadz", alias: [] };
const OKI = { id: "oki", nama: "Oki Setiana Dewi", gelar: "Ustadzah", alias: ["Teh Oki"] };
const FIRANDA = { id: "firanda", nama: "Firanda Andirja", gelar: "Ustadz Dr.", alias: [] };
const DIKENAL: PemateriDikenal[] = [UAH, UAS, KHALID, SYAFIQ, OKI, FIRANDA];

const pemateri = (teks: string) =>
  bacaPoster(teks, { hariIni: "2026-12-15", pemateri: DIKENAL }).pemateri;
const ada = (p: PemateriDikenal, yakin = true) => ({ nilai: { jenis: "ada", pemateri: p }, yakin });

describe("bacaPoster: Pemateri yang sudah dikenal", () => {
  it.each([
    { teks: "Bersama: Ustadz Dr. Adi Hidayat, Lc., M.A.", p: UAH },
    { teks: "Ust. Abdul Somad, Lc., MA", p: UAS },
    { teks: "USTADZ ABDUL SOMAD LC MA", p: UAS },
    { teks: "Kajian bersama UAH", p: UAH },
    { teks: "Ustadzah Oki Setiana Dewi", p: OKI },
    { teks: "Ngaji bareng Teh Oki", p: OKI },
    { teks: "Ustadz Dr. Firanda Andirja, M.A.", p: FIRANDA },
    { teks: "Pemateri : Khalid Basalamah", p: KHALID },
    { teks: "Al-Ustadz Khalid Basalamah, Lc., M.A. hafizhahullah", p: KHALID },
  ])("$teks → $p.id", ({ teks, p }) => {
    expect(pemateri(teks)).toEqual([ada(p)]);
  });

  it.each([
    { kasus: "salah baca OCR", teks: "Ustadz Khalid Basalamh", p: KHALID },
    { kasus: "nama sebagian", teks: "Ustadz Firanda", p: FIRANDA },
    { kasus: "nama lebih lengkap", teks: "Ustadz Abdul Somad Batubara", p: UAS },
  ])("$kasus ($teks) → $p.id, kurang yakin", ({ teks, p }) => {
    expect(pemateri(teks)).toEqual([ada(p, false)]);
  });

  it("beberapa Pemateri dibaca sesuai urutan di poster", () => {
    expect(pemateri("Pemateri:\nUstadz Abdul Somad, Lc., MA\nUstadz Adi Hidayat")).toEqual([
      ada(UAS),
      ada(UAH),
    ]);
  });

  it("Pemateri yang disebut dua kali hanya muncul sekali", () => {
    expect(pemateri("Bersama UAH\nUstadz Adi Hidayat, Lc., M.A.")).toEqual([ada(UAH)]);
  });
});

describe("bacaPoster: Pemateri baru", () => {
  it("nama bergelar yang tidak dikenal menjadi usulan Pemateri baru, kurang yakin", () => {
    expect(pemateri("Syaikh Prof. Dr. Abdurrazzaq bin Abdul Muhsin Al-Badr hafizhahullah")).toEqual(
      [
        {
          nilai: {
            jenis: "baru",
            nama: "Abdurrazzaq bin Abdul Muhsin Al-Badr",
            gelar: "Syaikh Prof. Dr.",
          },
          yakin: false,
        },
      ],
    );
  });

  it("nama setelah label tanpa gelar", () => {
    expect(pemateri("Narasumber: Abu Fairuz Ahmad Ridwan")).toEqual([
      { nilai: { jenis: "baru", nama: "Abu Fairuz Ahmad Ridwan", gelar: "" }, yakin: false },
    ]);
  });

  it("nama huruf kapital semua dirapikan", () => {
    expect(pemateri("KH. AHMAD BAHAUDDIN NURSALIM")).toEqual([
      { nilai: { jenis: "baru", nama: "Ahmad Bahauddin Nursalim", gelar: "KH." }, yakin: false },
    ]);
  });

  it("nama yang cocok dengan dua Pemateri tidak dipilihkan", () => {
    expect(pemateri("Ustadz Basalamah")).toEqual([
      { nilai: { jenis: "baru", nama: "Basalamah", gelar: "Ustadz" }, yakin: false },
    ]);
  });
});

describe("bacaPoster: tanpa Pemateri", () => {
  it.each([
    "Kajian Tafsir Al-Qur'an\nSetiap Ahad ba'da Subuh",
    "Terbuka untuk umum, ikhwan & akhwat",
    "Bersama keluarga tercinta",
    "Para ustadz dan ustadzah se-Jabodetabek",
  ])("%s → tidak ada Pemateri", (teks) => {
    expect(pemateri(teks)).toEqual([]);
  });
});

describe("calonPemateri", () => {
  it("nama yang perlu dicari di daftar Pemateri", () => {
    expect(
      calonPemateri("Tabligh Akbar\nBersama UAH\ndan Ust. Abdul Somad, Lc., MA\nPukul 08.00"),
    ).toEqual(["UAH", "Abdul Somad"]);
  });
});
