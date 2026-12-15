import { find } from "geo-tz";

export type ZonaWaktu = "WIB" | "WITA" | "WIT";

const ZONA_PER_OFFSET: Record<string, ZonaWaktu> = {
  "GMT+07:00": "WIB",
  "GMT+08:00": "WITA",
  "GMT+09:00": "WIT",
};

/**
 * WIB/WITA/WIT untuk sebuah koordinat, atau null bila titiknya tidak di salah satu
 * zona itu. Batas zona mengikuti provinsi, bukan garis bujur, jadi pakai geo-tz
 * (data batas zona IANA) lalu petakan menurut offset UTC-nya. geo-tz menggabungkan
 * zona yang aturannya sama sejak 1970 (Jayapura keluar sebagai Asia/Tokyo), dan titik
 * di laut keluar sebagai Etc/GMT-7 dan sejenisnya, jadi offset lebih andal daripada nama.
 */
export function zonaWaktuDariKoordinat(lat: number, lng: number): ZonaWaktu | null {
  for (const iana of find(lat, lng)) {
    const zona = ZONA_PER_OFFSET[offsetUtc(iana)];
    if (zona) return zona;
  }
  return null;
}

const offsetCache = new Map<string, string>();

function offsetUtc(iana: string): string {
  let offset = offsetCache.get(iana);
  if (offset === undefined) {
    // Indonesia tidak memakai DST, jadi satu tanggal acuan cukup.
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: iana,
      timeZoneName: "longOffset",
    }).formatToParts(new Date("2026-01-01T00:00:00Z"));
    offset = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    offsetCache.set(iana, offset);
  }
  return offset;
}
