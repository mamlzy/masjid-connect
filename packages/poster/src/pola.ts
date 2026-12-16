import { HARI, hariDari, type Hari, type Pola, type Tanggal } from "@workspace/jadwal";

import type { Kolom } from "./baca.ts";
import { AKHIR, AWAL } from "./teks.ts";

// "minggu" juga berarti pekan ("minggu ke-2", "minggu ini"); saat itu bukan nama hari.
const BUKAN_HARI = String.raw`(?!\s*(?:ke|ini|depan|lalu|pertama|kedua|ketiga|keempat|kelima|terakhir)${AKHIR})`;

const EJAAN_HARI: [Hari, string][] = [
  ["monday", "senin|senen"],
  ["tuesday", "selasa"],
  ["wednesday", "rabu"],
  ["thursday", "kamis"],
  ["friday", String.raw`jum'?u?'?at|jum'?ah|jumu'?ah`],
  ["saturday", "sabtu"],
  ["sunday", String.raw`ahad|minggu${BUKAN_HARI}`],
];

// Nama jalan ("Jl. Senin Raya") bukan hari Kajian.
const POLA_HARI = new RegExp(
  String.raw`${AWAL}(?<!(?:jl|jln|jalan|gg|gang)\.?\s+)(malam\s+)?(?:hari\s+)?` +
    `(?:${EJAAN_HARI.map(([, e]) => `(${e})`).join("|")})${AKHIR}`,
  "gu",
);

interface HariDisebut {
  hari: Hari;
  /** "malam Jum'at" = Kamis malam: `hari` sudah digeser ke hari sebelumnya. */
  malam: boolean;
  mulai: number;
  akhir: number;
}

function hariDisebut(teks: string): HariDisebut[] {
  return [...teks.matchAll(POLA_HARI)].map((m) => {
    const i = m.slice(2).findIndex(Boolean);
    const malam = Boolean(m[1]);
    const hari = EJAAN_HARI[i]![0];
    return {
      hari: malam ? HARI[(HARI.indexOf(hari) + 6) % 7]! : hari,
      malam,
      mulai: m.index,
      akhir: m.index + m[0].length,
    };
  });
}

const urut = (hari: Hari[]) => HARI.filter((h) => hari.includes(h));

const NOMOR_PEKAN: Record<string, number | null> = {
  pertama: 1,
  kesatu: 1,
  satu: 1,
  kedua: 2,
  dua: 2,
  ketiga: 3,
  tiga: 3,
  keempat: 4,
  empat: 4,
  kelima: 5,
  lima: 5,
  terakhir: null,
};
const NOMOR = String.raw`(?:[1-5]|${Object.keys(NOMOR_PEKAN).join("|")})${AKHIR}`;
const KE = String.raw`ke\s*-?\s*`;
// "pekan ke-2", "pekan pertama & ketiga", "ke-2 dan ke-4", "minggu ke 1"; tepat setelah nama hari.
const POLA_PEKAN = new RegExp(
  String.raw`^\s*,?\s*(?:(?:pekan|minggu)\s+(?:${KE})?|${KE})${NOMOR}` +
    String.raw`(?:\s*(?:,|&|dan|\+)\s*(?:${KE})?${NOMOR})*`,
  "u",
);

function pekanSetelah(teks: string, dari: number): (number | null)[] | null {
  const m = POLA_PEKAN.exec(teks.slice(dari));
  if (!m) return null;
  return [...m[0].matchAll(new RegExp(NOMOR, "gu"))].map(([n]) =>
    /\d/.test(n) ? Number(n) : NOMOR_PEKAN[n]!,
  );
}

const BULAN: [number, string][] = [
  [1, "januari|jan"],
  [2, "februari|pebruari|feb|peb"],
  [3, "maret|mar"],
  [4, "april|apr"],
  [5, "mei"],
  [6, "juni|jun"],
  [7, "juli|jul"],
  [8, "agustus|agu|agt|ags|aug"],
  [9, "september|sept|sep"],
  [10, "oktober|okt|oct"],
  [11, "november|nopember|nov|nop"],
  [12, "desember|des|dec"],
];

const POLA_TANGGAL_NAMA = new RegExp(
  String.raw`${AWAL}(\d{1,2})\s*-?\s*(?:${BULAN.map(([, e]) => `(${e})`).join("|")})\.?${AKHIR}(?:\s*,?\s*(\d{4})${AKHIR})?`,
  "gu",
);
const POLA_TANGGAL_ANGKA = /(?<![\d.:/-])(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/gu;

const dua = (n: number) => String(n).padStart(2, "0");

function tanggalSah(t: number, b: number, th: number): Tanggal | null {
  const d = new Date(Date.UTC(th, b - 1, t));
  if (d.getUTCFullYear() !== th || d.getUTCMonth() !== b - 1 || d.getUTCDate() !== t) return null;
  return `${th}-${dua(b)}-${dua(t)}`;
}

interface TanggalDisebut {
  tanggal: Tanggal;
  mulai: number;
}

/** Tanggal Masehi di poster. Tanpa tahun = tanggal itu yang terdekat mulai `hariIni`. */
function tanggalDisebut(teks: string, hariIni: Tanggal): TanggalDisebut[] {
  const tahunIni = Number(hariIni.slice(0, 4));
  const hasil: TanggalDisebut[] = [];
  for (const m of teks.matchAll(POLA_TANGGAL_NAMA)) {
    const bulan = BULAN[m.slice(2, 14).findIndex(Boolean)]![0];
    const tahun = m[14];
    let tanggal = tanggalSah(Number(m[1]), bulan, Number(tahun ?? tahunIni));
    if (tanggal && !tahun && tanggal < hariIni) {
      tanggal = tanggalSah(Number(m[1]), bulan, tahunIni + 1);
    }
    if (tanggal) hasil.push({ tanggal, mulai: m.index });
  }
  for (const m of teks.matchAll(POLA_TANGGAL_ANGKA)) {
    const tahun = m[4]!.length === 2 ? 2000 + Number(m[4]) : Number(m[4]);
    const tanggal = tanggalSah(Number(m[1]), Number(m[3]), tahun);
    if (tanggal) hasil.push({ tanggal, mulai: m.index });
  }
  return hasil.toSorted((a, b) => a.mulai - b.mulai);
}

const POLA_RUTIN = new RegExp(
  String.raw`${AWAL}(?:setiap|tiap|rutin|pekanan|mingguan)${AKHIR}(?!\s*bulan)`,
  "u",
);

/**
 * Pola Kajian dari poster:
 * - nama hari + "pekan ke-N" → bulanan;
 * - "setiap/tiap/rutin" + nama hari → mingguan;
 * - tanggal Masehi → sekali (kurang yakin bila nama harinya tidak cocok);
 * - nama hari saja → mingguan, kurang yakin.
 */
export function bacaPola(teks: string, hariIni: Tanggal): Kolom<Pola> | null {
  const daftarHari = hariDisebut(teks);
  const adaMalam = daftarHari.some((h) => h.malam);

  for (const h of daftarHari) {
    const pekan = pekanSetelah(teks, h.akhir);
    if (!pekan) continue;
    const pekanKe = [...new Set(pekan.filter((n): n is number => n !== null))].toSorted(
      (a, b) => a - b,
    );
    return {
      nilai: { kind: "monthly", day: h.hari, weeksOfMonth: pekanKe },
      yakin: !h.malam && pekan.every((n) => n !== null),
    };
  }

  const daftarTanggal = tanggalDisebut(teks, hariIni);
  const rutin = POLA_RUTIN.exec(teks);
  if (rutin && daftarHari.length) {
    const akhirBaris = teks.indexOf("\n", rutin.index);
    const sebaris = daftarHari.filter(
      (h) => h.mulai > rutin.index && (akhirBaris < 0 || h.mulai < akhirBaris),
    );
    const hari = urut((sebaris.length ? sebaris : daftarHari).map((h) => h.hari));
    return {
      nilai: { kind: "weekly", days: hari },
      yakin: !adaMalam && !daftarTanggal.length,
    };
  }

  const [pertama] = daftarTanggal;
  if (pertama) {
    const hariCocok =
      !daftarHari.length || daftarHari.some((h) => h.hari === hariDari(pertama.tanggal));
    const satuTanggal = daftarTanggal.every((t) => t.tanggal === pertama.tanggal);
    return {
      nilai: { kind: "one_off", date: pertama.tanggal },
      yakin: hariCocok && satuTanggal,
    };
  }

  if (daftarHari.length) {
    return {
      nilai: { kind: "weekly", days: urut(daftarHari.map((h) => h.hari)) },
      yakin: false,
    };
  }
  return null;
}
