import { communityPhotos, lectures, speakers, users, exceptions, places } from "@workspace/db";
import { and, eq, inArray, isNull, ne, sql, type AnyColumn, type SQL } from "drizzle-orm";

/**
 * Filter tampilan publik. Setiap jalur baca publik (peta, detail, daftar, cari, Kajianku)
 * memakai konstanta di file ini, supaya data Ditolak dan Usulan akun Ditahan hilang di
 * semua tempat sekaligus.
 *
 * `bukanUsulanDitahan`: buang Usulan yang pengusulnya Ditahan. Data yang sudah Terverifikasi
 * tetap tampil, karena sudah dibenarkan akun lain atau Admin. Pakai untuk tabel apa pun yang punya kolom `status` dan `pengusulId`.
 */
export function notOnHoldProposal(column: { status: AnyColumn; proposerId: AnyColumn }): SQL {
  return sql`NOT (${column.status} = 'proposed' AND EXISTS (
    SELECT 1 FROM ${users} WHERE ${users.id} = ${column.proposerId} AND ${users.onHold}
  ))`;
}

/**
 * Tempat yang boleh tampil ke publik: bukan Ditolak, bukan Usulan akun Ditahan, dan tidak
 * disembunyikan (misal hilang dari OSM saat impor dan tidak punya Kajian).
 */
export const VISIBLE_PLACE = and(
  ne(places.status, "rejected"),
  notOnHoldProposal(places),
  eq(places.hidden, false),
)!;

/**
 * Kajian yang boleh tampil ke publik: Usulan atau Terverifikasi (bukan Ditolak/Berhenti),
 * dan bukan Usulan akun Ditahan. Tidak memeriksa Tempat-nya; lihat KAJIAN_DAN_TEMPAT_TAMPIL.
 */
export const VISIBLE_LECTURE = and(
  inArray(lectures.status, ["proposed", "verified"]),
  notOnHoldProposal(lectures),
)!;

/** Kajian yang boleh tampil ke publik, di Tempat yang juga tampil (query harus join `tempat`). */
export const VISIBLE_LECTURE_AND_PLACE = and(VISIBLE_LECTURE, VISIBLE_PLACE)!;

/**
 * Pemateri yang boleh tampil ke publik: bukan Ditolak (oleh Admin), bukan Usulan akun
 * Ditahan, dan belum digabung ke Pemateri lain. Berlaku juga untuk daftar Pemateri sebuah
 * Kajian milik orang lain.
 */
export const VISIBLE_SPEAKER = and(
  ne(speakers.status, "rejected"),
  notOnHoldProposal(speakers),
  isNull(speakers.mergedIntoId),
)!;

/**
 * Seperti PEMATERI_TAMPIL, tetapi Pemateri yang sudah digabung ikut terbaca. Hanya untuk
 * jalur yang mengganti id lama dengan `digabungKe ?? id` (lihat `tujuanPemateri`).
 */
export const VISIBLE_OR_MERGED_SPEAKER = and(
  ne(speakers.status, "rejected"),
  notOnHoldProposal(speakers),
)!;

/**
 * Perubahan yang boleh tampil ke publik: bukan Ditolak dan bukan Usulan akun Ditahan.
 * Tidak memeriksa Kajian-nya; gabungkan dengan KAJIAN_DAN_TEMPAT_TAMPIL bila perlu.
 */
export const VISIBLE_EXCEPTION = and(
  ne(exceptions.status, "rejected"),
  notOnHoldProposal(exceptions),
)!;

/**
 * Foto Jamaah yang boleh tampil ke publik: belum dihapus Admin, dan pengunggahnya tidak
 * Ditahan. Berbeda dengan Usulan, foto tidak punya status Terverifikasi, jadi semua foto
 * akun Ditahan disembunyikan sampai Admin memulihkan akunnya.
 */
export const VISIBLE_COMMUNITY_PHOTOS = and(
  eq(communityPhotos.status, "visible"),
  sql`NOT EXISTS (
    SELECT 1 FROM ${users} WHERE ${users.id} = ${communityPhotos.uploaderId} AND ${users.onHold}
  )`,
)!;

/** Status untuk keluaran publik: semua yang belum Terverifikasi tampil sebagai Usulan. */
export function visibilityStatus(status: string): "proposed" | "verified" {
  return status === "verified" ? "verified" : "proposed";
}

/** Kolom geometri PostGIS (`x` = bujur, `y` = lintang) sebagai `{ lat, lng }`. */
export function latLng(location: { x: number; y: number }): { lat: number; lng: number } {
  return { lat: location.y, lng: location.x };
}
