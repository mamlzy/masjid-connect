import { zoneFromIana, type TimeZone } from "@workspace/schedule";
import { find } from "geo-tz/all";

/** Titik di laut lepas keluar sebagai zona Etc (tanda Etc terbalik: GMT-7 = UTC+7). */
const SEA_ZONES: Record<string, TimeZone> = {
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
export function timeZoneFromCoordinates(lat: number, lng: number): TimeZone | null {
  const zones = find(lat, lng);
  for (const iana of zones) {
    const z = zoneFromIana(iana);
    if (z) return z;
  }
  for (const iana of zones) {
    if (SEA_ZONES[iana]) return SEA_ZONES[iana];
  }
  return null;
}
