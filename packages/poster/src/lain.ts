import type { Kolom } from "./baca.ts";
import { AKHIR, AWAL } from "./teks.ts";

/** "KAJIAN RUTIN AHAD PAGI" → "Kajian Rutin Ahad Pagi"; teks yang tidak kapital semua dibiarkan. */
function rapikanKapital(s: string): string {
  if (s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .replace(/(^|[\s(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}

const baris = (teks: string) =>
  teks
    .split("\n")
    .map((b) => b.trim())
    .filter(Boolean);

const POLA_JUDUL =
  /^(?:kajian|tabligh?|tablig|daurah|dauroh|majelis|majlis|ngaji|pengajian|kuliah|halaqah|tausiyah|tausiah)(?![\p{L}])/iu;
const POLA_LABEL = /^(judul|tema|kitab|materi|pembahasan)\s*:\s*(.{2,100})$/iu;
const POLA_KUTIP = /^"([^"]{3,100})"$/u;

/** Judul dan tema: dari baris berlabel ("Tema: …", yakin) atau tebakan baris (kurang yakin). */
export function bacaJudulTema(asli: string): {
  judul: Kolom<string> | null;
  tema: Kolom<string> | null;
} {
  let judul: Kolom<string> | null = null;
  let tema: Kolom<string> | null = null;
  for (const b of baris(asli)) {
    const label = POLA_LABEL.exec(b);
    if (label) {
      const nilai = rapikanKapital(label[2]!.trim());
      if (label[1]!.toLowerCase() === "judul") judul = { nilai, yakin: true };
      else tema ??= { nilai, yakin: true };
      continue;
    }
    const kutip = POLA_KUTIP.exec(b);
    if (kutip) tema ??= { nilai: rapikanKapital(kutip[1]!.trim()), yakin: false };
    else if (!judul && b.length <= 80 && POLA_JUDUL.test(b)) {
      judul = { nilai: rapikanKapital(b), yakin: false };
    }
  }
  return { judul, tema };
}

export type AudiensPoster = "muslimah" | "ikhwan";

const POLA_AUDIENS = new RegExp(
  `${AWAL}khusus\\s+(?:(muslimah|akhwat|wanita|perempuan|ibu-ibu|ibu|putri)|(ikhwan|pria|laki-laki|bapak-bapak|bapak|putra))${AKHIR}`,
  "u",
);

/** Audiens hanya diisi bila poster menulis "khusus …"; selain itu tetap Umum (bawaan form). */
export function bacaAudiens(t: string): Kolom<AudiensPoster> | null {
  const m = POLA_AUDIENS.exec(t);
  if (!m) return null;
  return { nilai: m[1] ? "muslimah" : "ikhwan", yakin: true };
}

const POLA_LINK =
  /(?:https?:\/\/\S+|(?<![\w.@/])(?:www\.)?(?:youtube\.com|youtu\.be|instagram\.com|facebook\.com|fb\.watch|tiktok\.com|zoom\.us)\/\S+)/iu;

/** Link live; hasil OCR sering salah satu huruf, jadi selalu kurang yakin. */
export function bacaLinkLive(asli: string): Kolom<string> | null {
  const m = POLA_LINK.exec(asli);
  if (!m) return null;
  const link = m[0].replace(/[).,;"]+$/u, "");
  return { nilai: /^https?:\/\//i.test(link) ? link : `https://${link}`, yakin: false };
}
