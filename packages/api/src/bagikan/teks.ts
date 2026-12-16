import { PRAYER_LABEL } from "@workspace/db/label";
import {
  hariDari,
  HARI,
  namaHari,
  type Hari,
  type Pola,
  type Tanggal,
  type WaktuKajian,
  type ZonaWaktu,
} from "@workspace/jadwal";

/** Teks untuk kartu preview dan meta Open Graph. Semua stabil: tidak bergantung hari ini. */

const NAMA_BULAN = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const GELAR_SINGKAT: Record<string, string> = { Ustadz: "Ust.", Ustadzah: "Ustdzh." };

/** "Ust. Ahmad Fauzan", sama seperti di web (`namaPemateri` di apps/web/src/lib/tempat.ts). */
export function namaPemateri(p: { honorific: string | null; name: string }): string {
  if (!p.honorific) return p.name;
  return `${GELAR_SINGKAT[p.honorific] ?? p.honorific} ${p.name}`;
}

/** "a", "a & b", "a, b & c". */
function gabung(daftar: string[]): string {
  if (daftar.length <= 1) return daftar.join("");
  return `${daftar.slice(0, -1).join(", ")} & ${daftar.at(-1)}`;
}

const urutHari = (hari: Hari[]) => HARI.filter((h) => hari.includes(h));

/** "Sabtu, 20 Desember 2026". */
export function formatTanggalPanjang(tanggal: Tanggal): string {
  const [y, m, d] = tanggal.split("-").map(Number);
  return `${namaHari(hariDari(tanggal))}, ${d} ${NAMA_BULAN[m! - 1]} ${y}`;
}

/**
 * Jadwal sebuah Kajian dalam satu baris: "Setiap Senin & Kamis · 19:30 WITA",
 * "Jumat pekan ke-1 & ke-3 · Ba'da Maghrib", "Sabtu, 20 Desember 2026 · 09:00 WIB".
 */
export function teksJadwal(pola: Pola, waktu: WaktuKajian, zona: ZonaWaktu): string {
  const jam =
    waktu.kind === "fixed" ? `${waktu.time} ${zona}` : `Ba'da ${PRAYER_LABEL[waktu.prayer]}`;
  switch (pola.kind) {
    case "weekly":
      return `Setiap ${gabung(urutHari(pola.days).map(namaHari))} · ${jam}`;
    case "monthly": {
      const pekan = [...new Set(pola.weeksOfMonth)].toSorted((a, b) => a - b).map((n) => `ke-${n}`);
      return `${namaHari(pola.day)} pekan ${gabung(pekan)} · ${jam}`;
    }
    case "one_off":
      return `${formatTanggalPanjang(pola.date)} · ${jam}`;
  }
}
