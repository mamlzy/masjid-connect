import { hitungSesi, type Kajian, type Sesi, type TempatJadwal } from "./sesi.ts";
import { tambahHari, type Tanggal } from "./tanggal.ts";
import { tanggalLokal } from "./zona.ts";

/** Perubahan hanya boleh dicatat untuk Sesi sampai sekian hari setelah hari ini (lokal Tempat). */
export const BATAS_HARI_PERUBAHAN = 30;

export type SesiBisaDiubah<P> =
  | { hasil: "boleh"; sesi: Sesi<P> }
  /** Sesi sudah dimulai atau tanggalnya sudah lewat. */
  | { hasil: "sudah_lewat" }
  /** Lebih dari BATAS_HARI_PERUBAHAN hari ke depan. */
  | { hasil: "terlalu_jauh" }
  /** Pola Kajian tidak jatuh pada tanggal itu. */
  | { hasil: "tidak_ada_sesi" };

/**
 * Apakah Sesi Kajian pada `tanggal` (lokal Tempat) boleh diberi Perubahan pada saat
 * `sekarang`: Sesi menurut pola harus ada, belum dimulai, dan paling jauh
 * BATAS_HARI_PERUBAHAN hari setelah hari ini di zona Tempat.
 */
export function sesiBisaDiubah<P>({
  kajian,
  tempat,
  tanggal,
  sekarang,
}: {
  kajian: Kajian<P>;
  tempat: TempatJadwal;
  tanggal: Tanggal;
  sekarang: Date;
}): SesiBisaDiubah<P> {
  const hariIni = tanggalLokal(sekarang, tempat.zonaWaktu);
  if (tanggal < hariIni) return { hasil: "sudah_lewat" };
  if (tanggal > tambahHari(hariIni, BATAS_HARI_PERUBAHAN)) return { hasil: "terlalu_jauh" };
  const [sesi] = hitungSesi({ kajian, tempat, rentang: { dari: tanggal, sampai: tanggal } });
  if (!sesi) return { hasil: "tidak_ada_sesi" };
  if (sesi.mulai.getTime() <= sekarang.getTime()) return { hasil: "sudah_lewat" };
  return { hasil: "boleh", sesi };
}
