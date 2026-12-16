/** Indonesian time zones. There is no daylight saving, so the offsets are fixed. */
export type TimeZone = "WIB" | "WITA" | "WIT";

const HOUR_OFFSET: Record<TimeZone, number> = { WIB: 7, WITA: 8, WIT: 9 };

/** Local time `HH:MM` (24-hour). */
export type Time = string;

function toMinutes(time: Time): number {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!m) throw new RangeError(`Invalid time: ${time}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Absolute time for a local date + time in that zone. */
export function localTimeToInstant(date: string, time: Time, zone: TimeZone): Date {
  const midnightUtc = Date.parse(`${date}T00:00:00Z`);
  return new Date(midnightUtc + (toMinutes(time) - HOUR_OFFSET[zone] * 60) * 60_000);
}

/** Local time `HH:MM` from an absolute time, rounded down to the minute. */
export function instantToLocalTime(instant: Date, zone: TimeZone): Time {
  return new Date(instant.getTime() + HOUR_OFFSET[zone] * 3_600_000).toISOString().slice(11, 16);
}

/** Calendar date in that zone for an absolute time, e.g. "today" at the Place. */
export function localDate(instant: Date, zone: TimeZone): string {
  return new Date(instant.getTime() + HOUR_OFFSET[zone] * 3_600_000).toISOString().slice(0, 10);
}

const IANA_ZONES: Record<string, TimeZone> = {
  "Asia/Jakarta": "WIB",
  "Asia/Pontianak": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Jayapura": "WIT",
};

/**
 * Indonesian zone from an IANA zone name (e.g. the visitor's device zone), or null.
 * The only IANA to WIB/WITA/WIT map; zone from coordinates lives in `@workspace/api`.
 */
export function zoneFromIana(iana: string): TimeZone | null {
  return IANA_ZONES[iana] ?? null;
}

/**
 * Place local time with a zone label, e.g. "19:30 WITA". When the visitor's zone differs,
 * the conversion is appended: "19:30 WITA (18:30 WIB)".
 */
export function formatTime(time: Time, placeZone: TimeZone, visitorZone?: TimeZone | null): string {
  const main = `${time} ${placeZone}`;
  if (!visitorZone || visitorZone === placeZone) return main;
  const offset = (HOUR_OFFSET[visitorZone] - HOUR_OFFSET[placeZone]) * 60;
  const minutes = (((toMinutes(time) + offset) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${main} (${hh}:${mm} ${visitorZone})`;
}
