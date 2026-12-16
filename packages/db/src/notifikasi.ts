/**
 * Jenis notifikasi push, urut prioritas (yang pertama paling penting) saat batas harian
 * tercapai. Hanya konstanta (tanpa import) supaya web boleh memakainya.
 */
export const JENIS_NOTIFIKASI = ["exception", "reminder", "verified", "new_lecture"] as const;

export type JenisNotifikasi = (typeof JENIS_NOTIFIKASI)[number];
