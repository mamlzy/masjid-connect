import type { Outputs } from "@/lib/orpc";

export type PlaceDetail = Outputs["place"]["detail"];
export type PlaceLecture = PlaceDetail["lectures"][number];
export type PlaceOccurrence = PlaceLecture["occurrences"][number];
export type SpeakerSummary = PlaceDetail["speakers"][number];

const SHORT_HONORIFICS: Record<string, string> = { Ustadz: "Ust.", Ustadzah: "Ustdzh." };

/** "Ust. Ahmad Fauzan"; known honorifics are abbreviated as on posters. */
export function speakerName(speaker: Pick<SpeakerSummary, "honorific" | "name">): string {
  if (!speaker.honorific) return speaker.name;
  return `${SHORT_HONORIFICS[speaker.honorific] ?? speaker.honorific} ${speaker.name}`;
}

/** Directions deep link to the Place's coordinates. */
export function directionsLink(location: { lat: number; lng: number }) {
  const { lat, lng } = location;
  return {
    googleMaps: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
    waze: `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`,
  };
}

/** Great-circle distance in meters. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** "350 m", "1,2 km", "12 km". */
export function formatDistance(meter: number): string {
  if (meter < 1000) return `${Math.round(meter / 10) * 10} m`;
  const km = meter / 1000;
  return `${km.toLocaleString("id-ID", { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

/** "15 Des". The Place's local date, independent of the runtime time zone. */
export function formatShortDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}
