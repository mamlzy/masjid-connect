import type { NamaSholat, WaktuKajian } from "@workspace/jadwal";

import type { Kolom } from "./baca.ts";
import { AKHIR, AWAL } from "./teks.ts";

/** Ejaan nama sholat yang biasa muncul di poster (setelah `rapikan`). */
const EJAAN_SHOLAT: [NamaSholat, string][] = [
  ["fajr", String.raw`s[hy]?ubuh|shubuh|fajr|fajar`],
  ["dhuhr", String.raw`dz?uh(?:u|ü)?r|zh?uhur|dhuhur|dhuhr|zuhur|lohor|luhur`],
  ["asr", String.raw`'?ash?a?r|'?ashr|asar`],
  ["maghrib", String.raw`magh?rib|maghreb`],
  ["isha", String.raw`'?isya'?k?|isyak|isha'?`],
];

const BADA = String.raw`(?:ba'?d(?:h)?a|bakda|ba'?da'?|selepas|setelah|bakdal)`;
const SHOLAT_KATA = String.raw`(?:sholat|shalat|solat|salat)\s+`;

const POLA_BADA = new RegExp(
  `${AWAL}${BADA}\\s+(?:${SHOLAT_KATA})?(?:${EJAAN_SHOLAT.map(([, e]) => `(${e})`).join("|")}|(jum'?u?'?at))${AKHIR}`,
  "u",
);

/** "ba'da Maghrib" dan variasinya. Ba'da Jum'at dibaca sebagai ba'da Dzuhur, kurang yakin. */
export function bacaBada(teks: string): Kolom<WaktuKajian> | null {
  const m = POLA_BADA.exec(teks);
  if (!m) return null;
  const i = m.slice(1).findIndex(Boolean);
  if (i === EJAAN_SHOLAT.length) {
    return { nilai: { kind: "after_prayer", prayer: "dhuhr" }, yakin: false };
  }
  return { nilai: { kind: "after_prayer", prayer: EJAAN_SHOLAT[i]![0] }, yakin: true };
}

const JAM = String.raw`(\d{1,2})(?:[.:](\d{2}))?`;
const POLA_JAM = new RegExp(
  String.raw`(?:${AWAL}(pukul|pkl\.?|jam|waktu)\s*:?\s*)?(?<![\d.:,])${JAM}(?!\d|[.:,]\d)` +
    String.raw`(?:\s*(pagi|siang|sore|malam)${AKHIR})?(?:\s*(wib|wita|wit)${AKHIR})?` +
    String.raw`(\s*(?:-|s\.?\s?\/?\s?d\.?|sampai|hingga)\s*\d{1,2}[.:]\d{2})?`,
  "gu",
);

const dua = (n: number) => String(n).padStart(2, "0");

/** Jam ke 24 jam menurut keterangan pagi/siang/sore/malam. */
function jam24(jam: number, bagian: string | undefined): number {
  if (bagian === "siang" && jam <= 5) return jam + 12;
  if (bagian === "sore" && jam < 12) return jam + 12;
  if (bagian === "malam" && jam >= 6 && jam < 12) return jam + 12;
  return jam;
}

/** Jam mulai: `19.30`, `19:30`, `pukul 7 malam`. Rentang "16.00 - 17.30" diambil awalnya. */
export function bacaJam(teks: string): Kolom<WaktuKajian> | null {
  const temuan: { jam: string; yakin: boolean }[] = [];
  for (const m of teks.matchAll(POLA_JAM)) {
    const [, penanda, j, mnt, bagian, zona, rentang] = m;
    // Angka tanpa penanda apa pun harus berbentuk HH.MM.
    if (!penanda && mnt === undefined) continue;
    const jam = jam24(Number(j), bagian);
    const menit = Number(mnt ?? 0);
    if (jam > 23 || menit > 59) continue;
    const bertanda = Boolean(penanda || zona || rentang || bagian);
    // "pukul 8" tanpa menit dan tanpa pagi/malam bisa 08:00 atau 20:00.
    const ambigu = mnt === undefined && !bagian && jam < 12;
    temuan.push({ jam: `${dua(jam)}:${dua(menit)}`, yakin: bertanda && !ambigu });
  }
  const [pertama] = temuan;
  if (!pertama) return null;
  const beda = new Set(temuan.map((t) => t.jam)).size > 1;
  return { nilai: { kind: "fixed", time: pertama.jam }, yakin: pertama.yakin && !beda };
}

/** Waktu Kajian: ba'da sholat bila disebut (jam di sampingnya dianggap perkiraan), atau jam. */
export function bacaWaktu(teks: string): Kolom<WaktuKajian> | null {
  const bada = bacaBada(teks);
  const jam = bacaJam(teks);
  if (bada) return jam ? { ...bada, yakin: false } : bada;
  return jam;
}
