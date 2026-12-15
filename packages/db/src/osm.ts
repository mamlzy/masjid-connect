/**
 * Aturan OSM yang dipakai bersama impor OSM (packages/api) dan pencarian alamat Photon (web).
 * Hanya konstanta dan fungsi murni (tanpa import) supaya web boleh memakainya.
 */

/** Mushola/Musholla/Musala (dan variasi ejaannya), Surau, Langgar → Musholla. */
const POLA_MUSHOLLA = /\b(mush?[ao]ll?ah?|surau|langgar)\b/i;

/** Jenis Tempat yang bisa ditebak untuk tempat ibadah Islam di OSM. */
export type JenisOsm = "masjid" | "musholla";

/** Jenis Tempat untuk tempat ibadah Islam di OSM, ditebak dari namanya. */
export function tebakJenisOsm(nama: string): JenisOsm {
  return POLA_MUSHOLLA.test(nama) ? "musholla" : "masjid";
}

/** Nama yang jelas menyebut tempat ibadah Islam (dipakai bila tag `religion` tidak terbaca). */
export function namaTempatIbadahIslam(nama: string): boolean {
  return /\b(masjid|mesjid|mosque)\b/i.test(nama) || POLA_MUSHOLLA.test(nama);
}
