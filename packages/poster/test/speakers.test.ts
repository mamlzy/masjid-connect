import { describe, expect, it } from "vitest";

import { readPoster, calonPemateri, type PemateriDikenal } from "../src/index.ts";

const UAH = { id: "uah", name: "Adi Hidayat", honorific: "Ustadz", alias: ["UAH"] };
const UAS = { id: "uas", name: "Abdul Somad", honorific: "Ustadz", alias: ["UAS", "Ustadz Somad"] };
const KHALID = { id: "khalid", name: "Khalid Basalamah", honorific: "Ustadz", alias: [] };
const SYAFIQ = { id: "syafiq", name: "Syafiq Riza Basalamah", honorific: "Ustadz", alias: [] };
const OKI = { id: "oki", name: "Oki Setiana Dewi", honorific: "Ustadzah", alias: ["Teh Oki"] };
const FIRANDA = { id: "firanda", name: "Firanda Andirja", honorific: "Ustadz Dr.", alias: [] };
const KNOWN: PemateriDikenal[] = [UAH, UAS, KHALID, SYAFIQ, OKI, FIRANDA];

const speakers = (text: string) =>
  readPoster(text, { today: "2026-12-15", speakers: KNOWN }).speakers;
const exists = (p: PemateriDikenal, confirmed = true) => ({
  value: { kind: "existing", speakers: p },
  confirmed,
});

describe("bacaPoster: Pemateri yang sudah dikenal", () => {
  it.each([
    { text: "Bersama: Ustadz Dr. Adi Hidayat, Lc., M.A.", p: UAH },
    { text: "Ust. Abdul Somad, Lc., MA", p: UAS },
    { text: "USTADZ ABDUL SOMAD LC MA", p: UAS },
    { text: "Kajian bersama UAH", p: UAH },
    { text: "Ustadzah Oki Setiana Dewi", p: OKI },
    { text: "Ngaji bareng Teh Oki", p: OKI },
    { text: "Ustadz Dr. Firanda Andirja, M.A.", p: FIRANDA },
    { text: "Pemateri : Khalid Basalamah", p: KHALID },
    { text: "Al-Ustadz Khalid Basalamah, Lc., M.A. hafizhahullah", p: KHALID },
  ])("$teks → $p.id", ({ text, p }) => {
    expect(speakers(text)).toEqual([exists(p)]);
  });

  it.each([
    { testCase: "salah baca OCR", text: "Ustadz Khalid Basalamh", p: KHALID },
    { testCase: "nama sebagian", text: "Ustadz Firanda", p: FIRANDA },
    { testCase: "nama lebih lengkap", text: "Ustadz Abdul Somad Batubara", p: UAS },
  ])("$kasus ($teks) → $p.id, kurang yakin", ({ text, p }) => {
    expect(speakers(text)).toEqual([exists(p, false)]);
  });

  it("beberapa Pemateri dibaca sesuai urutan di poster", () => {
    expect(speakers("Pemateri:\nUstadz Abdul Somad, Lc., MA\nUstadz Adi Hidayat")).toEqual([
      exists(UAS),
      exists(UAH),
    ]);
  });

  it("Pemateri yang disebut dua kali hanya muncul sekali", () => {
    expect(speakers("Bersama UAH\nUstadz Adi Hidayat, Lc., M.A.")).toEqual([exists(UAH)]);
  });
});

describe("bacaPoster: Pemateri baru", () => {
  it("nama bergelar yang tidak dikenal menjadi usulan Pemateri baru, kurang yakin", () => {
    expect(speakers("Syaikh Prof. Dr. Abdurrazzaq bin Abdul Muhsin Al-Badr hafizhahullah")).toEqual(
      [
        {
          value: {
            kind: "new",
            name: "Abdurrazzaq bin Abdul Muhsin Al-Badr",
            honorific: "Syaikh Prof. Dr.",
          },
          confirmed: false,
        },
      ],
    );
  });

  it("nama setelah label tanpa gelar", () => {
    expect(speakers("Narasumber: Abu Fairuz Ahmad Ridwan")).toEqual([
      { value: { kind: "new", name: "Abu Fairuz Ahmad Ridwan", honorific: "" }, confirmed: false },
    ]);
  });

  it("nama huruf kapital semua dirapikan", () => {
    expect(speakers("KH. AHMAD BAHAUDDIN NURSALIM")).toEqual([
      {
        value: { kind: "new", name: "Ahmad Bahauddin Nursalim", honorific: "KH." },
        confirmed: false,
      },
    ]);
  });

  it("nama yang cocok dengan dua Pemateri tidak dipilihkan", () => {
    expect(speakers("Ustadz Basalamah")).toEqual([
      { value: { kind: "new", name: "Basalamah", honorific: "Ustadz" }, confirmed: false },
    ]);
  });
});

describe("bacaPoster: tanpa Pemateri", () => {
  it.each([
    "Kajian Tafsir Al-Qur'an\nSetiap Ahad ba'da Subuh",
    "Terbuka untuk umum, ikhwan & akhwat",
    "Bersama keluarga tercinta",
    "Para ustadz dan ustadzah se-Jabodetabek",
  ])("%s → tidak ada Pemateri", (text) => {
    expect(speakers(text)).toEqual([]);
  });
});

describe("calonPemateri", () => {
  it("nama yang perlu dicari di daftar Pemateri", () => {
    expect(
      calonPemateri("Tabligh Akbar\nBersama UAH\ndan Ust. Abdul Somad, Lc., MA\nPukul 08.00"),
    ).toEqual(["UAH", "Abdul Somad"]);
  });
});
