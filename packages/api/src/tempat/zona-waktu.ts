import type { ZonaWaktu } from "@workspace/jadwal";
import { find } from "geo-tz/all";

const ZONA_INDONESIA: Record<string, ZonaWaktu> = {
  "Asia/Jakarta": "WIB",
  "Asia/Pontianak": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Jayapura": "WIT",
};

/**
 * WIB/WITA/WIT untuk pin di daratan atau perairan Indonesia, atau null di luar Indonesia.
 * Memakai data geo-tz yang tidak digabung (`geo-tz/all`), jadi zona negara tetangga yang
 * offset-nya sama (Singapura, Kuching, Dili) tidak ikut lolos.
 */
export function zonaWaktuIndonesia(lat: number, lng: number): ZonaWaktu | null {
  for (const iana of find(lat, lng)) {
    const zona = ZONA_INDONESIA[iana];
    if (zona) return zona;
  }
  return null;
}
