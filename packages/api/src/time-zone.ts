import { zoneFromIana, type TimeZone } from "@workspace/schedule";
import { find } from "geo-tz/all";

/** Points on the open sea come out as Etc zones (Etc signs are inverted: GMT-7 = UTC+7). */
const SEA_ZONES: Record<string, TimeZone> = {
  "Etc/GMT-7": "WIB",
  "Etc/GMT-8": "WITA",
  "Etc/GMT-9": "WIT",
};

/**
 * WIB/WITA/WIT for a coordinate on Indonesian land or waters, or null when the point is
 * outside Indonesia. The only place a zone is derived from coordinates: used by the OSM
 * import, Proposed Places, location Edit Proposals, and the Home zone.
 *
 * Zone borders follow provinces, not meridians, so use geo-tz (IANA zone boundary data).
 * Use `geo-tz/all`, not the default: the default merges zones with identical rules since
 * 1970 (Jayapura becomes Asia/Tokyo, Kuching becomes Asia/Makassar), which makes Malaysia,
 * Singapore and Timor-Leste indistinguishable from Indonesia.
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
