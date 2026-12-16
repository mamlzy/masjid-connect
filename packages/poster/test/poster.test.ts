import { describe, expect, it } from "vitest";

import { readPoster, type PosterResult, type PemateriDikenal } from "../src/index.ts";

const UAH = { id: "uah", name: "Adi Hidayat", honorific: "Ustadz", alias: ["UAH"] };
const UAS = { id: "uas", name: "Abdul Somad", honorific: "Ustadz", alias: ["UAS"] };
const KNOWN: PemateriDikenal[] = [UAH, UAS];

const read = (text: string) => readPoster(text, { today: "2026-12-15", speakers: KNOWN });

const EMPTY: PosterResult = {
  title: null,
  pattern: null,
  timing: null,
  speakers: [],
  topic: null,
  audience: null,
  livestreamUrl: null,
};

// Teks mirip keluaran tesseract untuk poster sungguhan: huruf kapital, baris pecah, sisa noise.
describe("bacaPoster: poster utuh", () => {
  it("Kajian Rutin mingguan dengan kitab", () => {
    const text = `KAJIAN RUTIN AHAD PAGI
Masjid Al-Hidayah
Kitab: Riyadhus Shalihin
Bersama
Ustadz Dr. Adi Hidayat, Lc., M.A.
Setiap Ahad, Pukul 08.00 - 10.00 WIB
Terbuka untuk umum ikhwan & akhwat
Info: 0812-3456-7890`;
    expect(read(text)).toEqual({
      ...EMPTY,
      title: { value: "Kajian Rutin Ahad Pagi", confirmed: false },
      pattern: { value: { kind: "weekly", days: ["sunday"] }, confirmed: true },
      timing: { value: { kind: "fixed", time: "08:00" }, confirmed: true },
      speakers: [{ value: { kind: "existing", speakers: UAH }, confirmed: true }],
      topic: { value: "Riyadhus Shalihin", confirmed: true },
    });
  });

  it("Tabligh Akbar sekali, ba'da Maghrib, dengan link live", () => {
    const text = `TABLIGH AKBAR
“Menjemput Hidayah”
Bersama :
USTADZ ABDUL SOMAD, Lc., MA
Sabtu, 26 Desember 2026 / 15 Rajab 1448 H
Ba’da Maghrib s.d selesai
Masjid Raya Al-Falah
Live: youtube.com/@masjidalfalah`;
    expect(read(text)).toEqual({
      ...EMPTY,
      title: { value: "Tabligh Akbar", confirmed: false },
      pattern: { value: { kind: "one_off", date: "2026-12-26" }, confirmed: true },
      timing: { value: { kind: "after_prayer", prayer: "maghrib" }, confirmed: true },
      speakers: [{ value: { kind: "existing", speakers: UAS }, confirmed: true }],
      topic: { value: "Menjemput Hidayah", confirmed: false },
      livestreamUrl: { value: "https://youtube.com/@masjidalfalah", confirmed: false },
    });
  });

  it("Kajian muslimah bulanan dengan Pemateri baru", () => {
    const text = `Kajian Muslimah
Tema : Fiqih Wanita Sehari-hari
Ustadzah Halimah Alaydrus
Setiap Sabtu pekan ke-2 & ke-4
Pkl. 09.30 WITA
Khusus Muslimah`;
    expect(read(text)).toEqual({
      ...EMPTY,
      title: { value: "Kajian Muslimah", confirmed: false },
      pattern: {
        value: { kind: "monthly", day: "saturday", weeksOfMonth: [2, 4] },
        confirmed: true,
      },
      timing: { value: { kind: "fixed", time: "09:30" }, confirmed: true },
      speakers: [
        {
          value: { kind: "new", name: "Halimah Alaydrus", honorific: "Ustadzah" },
          confirmed: false,
        },
      ],
      topic: { value: "Fiqih Wanita Sehari-hari", confirmed: true },
      audience: { value: "women", confirmed: true },
    });
  });

  it.each([
    { testCase: "noise OCR", text: "~~ ,,. 1ll |I ;;\nAL - ..  ~\n|||" },
    { testCase: "teks kosong", text: "" },
    { testCase: "teks bukan poster kajian", text: "Dijual rumah 2 lantai\nHubungi 0812 3456 7890" },
  ])("$kasus → semua kolom kosong", ({ text }) => {
    expect(read(text)).toEqual(EMPTY);
  });
});

describe("bacaPoster: audiens", () => {
  it.each([
    { text: "Khusus Muslimah", audience: "women" },
    { text: "KHUSUS AKHWAT", audience: "women" },
    { text: "Khusus ibu-ibu", audience: "women" },
    { text: "Khusus Ikhwan", audience: "men" },
    { text: "khusus laki-laki", audience: "men" },
  ])("$teks → $audiens", ({ text, audience }) => {
    expect(read(text).audience).toEqual({ value: audience, confirmed: true });
  });

  it.each(["Terbuka untuk umum", "Ikhwan & Akhwat", "Kajian Muslimah dan keluarga"])(
    "%s → audiens tidak diisi",
    (text) => {
      expect(read(text).audience).toBeNull();
    },
  );
});
