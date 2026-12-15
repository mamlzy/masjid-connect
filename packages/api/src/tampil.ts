import { fotoJamaah, kajian, pemateri, pengguna, perubahan, tempat } from "@workspace/db";
import { and, eq, inArray, isNull, ne, sql, type AnyColumn, type SQL } from "drizzle-orm";

/**
 * Filter tampilan publik. Setiap jalur baca publik (peta, detail, daftar, cari, Kajianku)
 * memakai konstanta di file ini, supaya data Ditolak dan Usulan akun Ditahan hilang di
 * semua tempat sekaligus.
 *
 * `bukanUsulanDitahan`: buang Usulan yang pengusulnya Ditahan. Data yang sudah Terverifikasi
 * tetap tampil, karena sudah dibenarkan akun lain atau Admin. Pakai untuk tabel apa pun yang punya kolom `status` dan `pengusulId`.
 */
export function bukanUsulanDitahan(kolom: { status: AnyColumn; pengusulId: AnyColumn }): SQL {
  return sql`NOT (${kolom.status} = 'usulan' AND EXISTS (
    SELECT 1 FROM ${pengguna} WHERE ${pengguna.id} = ${kolom.pengusulId} AND ${pengguna.ditahan}
  ))`;
}

/**
 * Tempat yang boleh tampil ke publik: bukan Ditolak, bukan Usulan akun Ditahan, dan tidak
 * disembunyikan (misal hilang dari OSM saat impor dan tidak punya Kajian).
 */
export const TEMPAT_TAMPIL = and(
  ne(tempat.status, "ditolak"),
  bukanUsulanDitahan(tempat),
  eq(tempat.tersembunyi, false),
)!;

/**
 * Kajian yang boleh tampil ke publik: Usulan atau Terverifikasi (bukan Ditolak/Berhenti),
 * dan bukan Usulan akun Ditahan. Tidak memeriksa Tempat-nya; lihat KAJIAN_DAN_TEMPAT_TAMPIL.
 */
export const KAJIAN_TAMPIL = and(
  inArray(kajian.status, ["usulan", "terverifikasi"]),
  bukanUsulanDitahan(kajian),
)!;

/** Kajian yang boleh tampil ke publik, di Tempat yang juga tampil (query harus join `tempat`). */
export const KAJIAN_DAN_TEMPAT_TAMPIL = and(KAJIAN_TAMPIL, TEMPAT_TAMPIL)!;

/**
 * Pemateri yang boleh tampil ke publik: bukan Ditolak (oleh Admin), bukan Usulan akun
 * Ditahan, dan belum digabung ke Pemateri lain. Berlaku juga untuk daftar Pemateri sebuah
 * Kajian milik orang lain.
 */
export const PEMATERI_TAMPIL = and(
  ne(pemateri.status, "ditolak"),
  bukanUsulanDitahan(pemateri),
  isNull(pemateri.digabungKe),
)!;

/**
 * Seperti PEMATERI_TAMPIL, tetapi Pemateri yang sudah digabung ikut terbaca. Hanya untuk
 * jalur yang mengganti id lama dengan `digabungKe ?? id` (lihat `tujuanPemateri`).
 */
export const PEMATERI_TAMPIL_ATAU_DIGABUNG = and(
  ne(pemateri.status, "ditolak"),
  bukanUsulanDitahan(pemateri),
)!;

/**
 * Perubahan yang boleh tampil ke publik: bukan Ditolak dan bukan Usulan akun Ditahan.
 * Tidak memeriksa Kajian-nya; gabungkan dengan KAJIAN_DAN_TEMPAT_TAMPIL bila perlu.
 */
export const PERUBAHAN_TAMPIL = and(
  ne(perubahan.status, "ditolak"),
  bukanUsulanDitahan(perubahan),
)!;

/**
 * Foto Jamaah yang boleh tampil ke publik: belum dihapus Admin, dan pengunggahnya tidak
 * Ditahan. Berbeda dengan Usulan, foto tidak punya status Terverifikasi, jadi semua foto
 * akun Ditahan disembunyikan sampai Admin memulihkan akunnya.
 */
export const FOTO_JAMAAH_TAMPIL = and(
  eq(fotoJamaah.status, "tampil"),
  sql`NOT EXISTS (
    SELECT 1 FROM ${pengguna} WHERE ${pengguna.id} = ${fotoJamaah.pengunggahId} AND ${pengguna.ditahan}
  )`,
)!;

/** Status untuk keluaran publik: semua yang belum Terverifikasi tampil sebagai Usulan. */
export function statusTampil(status: string): "usulan" | "terverifikasi" {
  return status === "terverifikasi" ? "terverifikasi" : "usulan";
}

/** Kolom geometri PostGIS (`x` = bujur, `y` = lintang) sebagai `{ lat, lng }`. */
export function latLng(lokasi: { x: number; y: number }): { lat: number; lng: number } {
  return { lat: lokasi.y, lng: lokasi.x };
}
