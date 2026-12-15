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

const NAMA_SHOLAT = {
  subuh: "Subuh",
  dzuhur: "Dzuhur",
  ashar: "Ashar",
  maghrib: "Maghrib",
  isya: "Isya",
} as const;

export const NAMA_JENIS_TEMPAT = {
  masjid: "Masjid",
  musholla: "Musholla",
  gedung: "Gedung",
  ruang_terbuka: "Ruang Terbuka",
} as const;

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
export function namaPemateri(p: { gelar: string | null; nama: string }): string {
  if (!p.gelar) return p.nama;
  return `${GELAR_SINGKAT[p.gelar] ?? p.gelar} ${p.nama}`;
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
  const jam = waktu.jenis === "jam" ? `${waktu.jam} ${zona}` : `Ba'da ${NAMA_SHOLAT[waktu.sholat]}`;
  switch (pola.jenis) {
    case "mingguan":
      return `Setiap ${gabung(urutHari(pola.hari).map(namaHari))} · ${jam}`;
    case "bulanan": {
      const pekan = [...new Set(pola.pekanKe)].toSorted((a, b) => a - b).map((n) => `ke-${n}`);
      return `${namaHari(pola.hari)} pekan ${gabung(pekan)} · ${jam}`;
    }
    case "sekali":
      return `${formatTanggalPanjang(pola.tanggal)} · ${jam}`;
  }
}
