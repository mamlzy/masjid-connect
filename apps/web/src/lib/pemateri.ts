import type { Outputs } from "@/lib/orpc";

export type ProfilPemateri = Outputs["pemateri"]["profil"];
export type KajianPemateri = ProfilPemateri["kajian"][number];
export type HasilCari = Outputs["cari"]["gabungan"];

/** "Ustadz Adi Hidayat": gelar ditulis lengkap, untuk judul profil. */
export function namaLengkap(p: { gelar: string | null; nama: string }): string {
  return p.gelar ? `${p.gelar} ${p.nama}` : p.nama;
}

const LABEL_SITUS: [RegExp, string][] = [
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "YouTube"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)facebook\.com$/, "Facebook"],
  [/(^|\.)(x|twitter)\.com$/, "X"],
  [/(^|\.)t\.me$/, "Telegram"],
];

/** Label singkat link resmi Pemateri: nama situs yang dikenal, atau host-nya. */
export function labelLink(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
  return LABEL_SITUS.find(([pola]) => pola.test(host))?.[1] ?? host;
}
