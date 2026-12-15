import { zonaDariIana, type ZonaWaktu } from "@workspace/jadwal";
import { find } from "geo-tz/all";

/** Titik di laut lepas keluar sebagai zona Etc (tanda Etc terbalik: GMT-7 = UTC+7). */
const ZONA_LAUT: Record<string, ZonaWaktu> = {
  "Etc/GMT-7": "WIB",
  "Etc/GMT-8": "WITA",
  "Etc/GMT-9": "WIT",
};

/**
 * WIB/WITA/WIT untuk sebuah koordinat di daratan atau perairan Indonesia, atau null bila
 * titiknya di luar Indonesia. Satu-satunya penurun zona dari koordinat: dipakai impor OSM,
 * Usulan Tempat, Usulan Edit lokasi, dan zona Beranda.
 *
 * Batas zona mengikuti provinsi, bukan garis bujur, jadi pakai geo-tz (data batas zona
 * IANA). Pakai `geo-tz/all`, bukan default-nya: default menggabungkan zona yang aturannya
 * sama sejak 1970 (Jayapura jadi Asia/Tokyo, Kuching jadi Asia/Makassar), sehingga
 * Malaysia, Singapura dan Timor Leste tidak bisa dibedakan dari Indonesia.
 */
export function zonaWaktuDariKoordinat(lat: number, lng: number): ZonaWaktu | null {
  const zona = find(lat, lng);
  for (const iana of zona) {
    const z = zonaDariIana(iana);
    if (z) return z;
  }
  for (const iana of zona) {
    if (ZONA_LAUT[iana]) return ZONA_LAUT[iana];
  }
  return null;
}
