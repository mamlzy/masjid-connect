import { find } from "geo-tz/all";

export type ZonaWaktu = "WIB" | "WITA" | "WIT";

/** Zona IANA di daratan dan perairan Indonesia. */
const ZONA_INDONESIA: Record<string, ZonaWaktu> = {
  "Asia/Jakarta": "WIB",
  "Asia/Pontianak": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Jayapura": "WIT",
};

/** Titik di laut lepas keluar sebagai zona Etc (tanda Etc terbalik: GMT-7 = UTC+7). */
const ZONA_LAUT: Record<string, ZonaWaktu> = {
  "Etc/GMT-7": "WIB",
  "Etc/GMT-8": "WITA",
  "Etc/GMT-9": "WIT",
};

/**
 * WIB/WITA/WIT untuk sebuah koordinat, atau null bila titiknya di luar Indonesia.
 * Batas zona mengikuti provinsi, bukan garis bujur, jadi pakai geo-tz (data batas zona
 * IANA). Pakai `geo-tz/all`, bukan default-nya: default menggabungkan zona yang aturannya
 * sama sejak 1970 (Jayapura jadi Asia/Tokyo, Kuching jadi Asia/Makassar), sehingga
 * Malaysia dan Timor Leste yang ikut terbawa ekstrak Geofabrik tidak bisa dibedakan.
 */
export function zonaWaktuDariKoordinat(lat: number, lng: number): ZonaWaktu | null {
  const zona = find(lat, lng);
  for (const iana of zona) {
    if (ZONA_INDONESIA[iana]) return ZONA_INDONESIA[iana];
  }
  for (const iana of zona) {
    if (ZONA_LAUT[iana]) return ZONA_LAUT[iana];
  }
  return null;
}
