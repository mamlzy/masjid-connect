/** Zona waktu Indonesia. Tidak ada daylight saving, jadi offset-nya tetap. */
export type TimeZone = "WIB" | "WITA" | "WIT";

const HOUR_OFFSET: Record<TimeZone, number> = { WIB: 7, WITA: 8, WIT: 9 };

/** Jam lokal `HH:MM` (24 jam). */
export type Time = string;

function toMinutes(time: Time): number {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!m) throw new RangeError(`Jam tidak valid: ${time}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Waktu absolut untuk tanggal + jam lokal di zona itu. */
export function localTimeToInstant(date: string, time: Time, zone: TimeZone): Date {
  const midnightUtc = Date.parse(`${date}T00:00:00Z`);
  return new Date(midnightUtc + (toMinutes(time) - HOUR_OFFSET[zone] * 60) * 60_000);
}

/** Jam lokal `HH:MM` dari waktu absolut, dibulatkan ke bawah ke menit. */
export function instantToLocalTime(instant: Date, zone: TimeZone): Time {
  return new Date(instant.getTime() + HOUR_OFFSET[zone] * 3_600_000).toISOString().slice(11, 16);
}

/** Tanggal kalender di zona itu untuk sebuah waktu absolut, misal "hari ini" di Tempat. */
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
 * Zona Indonesia dari nama zona IANA (misal zona perangkat pengunjung), atau null.
 * Satu-satunya peta IANA ke WIB/WITA/WIT; zona dari koordinat ada di `@workspace/api`.
 */
export function zoneFromIana(iana: string): TimeZone | null {
  return IANA_ZONES[iana] ?? null;
}

/**
 * Jam lokal Tempat dengan label zona, misal "19:30 WITA". Bila zona pengunjung berbeda,
 * ditambah konversinya: "19:30 WITA (18:30 WIB)".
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
