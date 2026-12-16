/**
 * Aturan OSM yang dipakai bersama impor OSM (packages/api) dan pencarian alamat Photon (web).
 * Hanya konstanta dan fungsi murni (tanpa import) supaya web boleh memakainya.
 */

/** Mushola/Musholla/Musala (dan variasi ejaannya), Surau, Langgar → Musholla. */
const MUSALLA_PATTERN = /\b(mush?[ao]ll?ah?|surau|langgar)\b/i;

/** Jenis Tempat yang bisa ditebak untuk tempat ibadah Islam di OSM. */
export type OsmKind = "mosque" | "musalla";

/** Jenis Tempat untuk tempat ibadah Islam di OSM, ditebak dari namanya. */
export function guessOsmKind(name: string): OsmKind {
  return MUSALLA_PATTERN.test(name) ? "musalla" : "mosque";
}

/** Nama yang jelas menyebut tempat ibadah Islam (dipakai bila tag `religion` tidak terbaca). */
export function islamicWorshipPlaceName(name: string): boolean {
  return /\b(masjid|mesjid|mosque)\b/i.test(name) || MUSALLA_PATTERN.test(name);
}
