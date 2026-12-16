import { describe, expect, it } from "vitest";

import { prayerSchedule, nextPrayer, type PrayerName, type SchedulePlace } from "../src/index.ts";

const CITIES = {
  Jakarta: { lat: -6.1754, lng: 106.8272, timeZone: "WIB" },
  Bandung: { lat: -6.9147, lng: 107.6098, timeZone: "WIB" },
  Makassar: { lat: -5.1477, lng: 119.4327, timeZone: "WITA" },
  Jayapura: { lat: -2.5337, lng: 140.7181, timeZone: "WIT" },
} satisfies Record<string, SchedulePlace>;

type Reference = Record<PrayerName, string>;

// Kemenag (Bimas Islam) reference, fetched via api.myquran.com on 2026-12-15.
const KEMENAG_REFERENCE: { city: keyof typeof CITIES; date: string; schedule: Reference }[] = [
  {
    city: "Jakarta",
    date: "2026-12-15",
    schedule: { fajr: "04:10", dhuhr: "11:51", asr: "15:17", maghrib: "18:05", isha: "19:21" },
  },
  {
    city: "Jakarta",
    date: "2026-06-15",
    schedule: { fajr: "04:39", dhuhr: "11:57", asr: "15:18", maghrib: "17:49", isha: "19:04" },
  },
  {
    city: "Bandung",
    date: "2026-12-15",
    schedule: { fajr: "04:06", dhuhr: "11:48", asr: "15:14", maghrib: "18:08", isha: "19:19" },
  },
  {
    city: "Bandung",
    date: "2026-06-15",
    schedule: { fajr: "04:37", dhuhr: "11:54", asr: "15:14", maghrib: "17:49", isha: "18:59" },
  },
  {
    city: "Makassar",
    date: "2026-12-15",
    schedule: { fajr: "04:22", dhuhr: "12:01", asr: "15:27", maghrib: "18:13", isha: "19:28" },
  },
  {
    city: "Makassar",
    date: "2026-06-15",
    schedule: { fajr: "04:47", dhuhr: "12:06", asr: "15:28", maghrib: "18:01", isha: "19:15" },
  },
  {
    city: "Jayapura",
    date: "2026-12-15",
    schedule: { fajr: "04:02", dhuhr: "11:36", asr: "15:01", maghrib: "17:43", isha: "18:58" },
  },
  {
    city: "Jayapura",
    date: "2026-06-15",
    schedule: { fajr: "04:17", dhuhr: "11:41", asr: "15:05", maghrib: "17:40", isha: "18:54" },
  },
];

const TOLERANCE_MINUTES = 3;

// Kemenag corrects Maghrib for the city's elevation. Bandung is ±700 m above sea level, so Kemenag's
// Maghrib is ±5 minutes later. Places do not store elevation, so this difference is accepted.
const SPECIAL_TOLERANCE: Partial<Record<`${keyof typeof CITIES}.${PrayerName}`, number>> = {
  "Bandung.maghrib": 6,
};

function minutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h! * 60 + m!;
}

describe("prayerSchedule", () => {
  it.each(KEMENAG_REFERENCE)(
    "$city $date is close to the Kemenag reference",
    ({ city, date, schedule }) => {
      const result = prayerSchedule(CITIES[city], date);
      for (const [name, referenceTime] of Object.entries(schedule) as [PrayerName, string][]) {
        const offset = Math.abs(minutes(result[name].time) - minutes(referenceTime));
        const tolerance = SPECIAL_TOLERANCE[`${city}.${name}`] ?? TOLERANCE_MINUTES;
        expect(
          offset,
          `${name}: ${result[name].time} vs Kemenag ${referenceTime}`,
        ).toBeLessThanOrEqual(tolerance);
      }
    },
  );

  it("local time and absolute time match each other in the Place's zone", () => {
    const { maghrib } = prayerSchedule(CITIES.Makassar, "2026-12-15");
    const local = new Date(maghrib.at.getTime() + 8 * 3_600_000).toISOString().slice(11, 16);
    expect(local).toBe(maghrib.time);
    expect(maghrib.at.toISOString().slice(0, 10)).toBe("2026-12-15");
  });
});

describe("nextPrayer", () => {
  // Kemenag reference for Jakarta 2026-12-15: Isha 19:21, Fajr on 16 Dec around 04:10.
  it.each([
    { now: "2026-12-15T03:00:00+07:00", prayer: "fajr", date: "2026-12-15" },
    { now: "2026-12-15T12:30:00+07:00", prayer: "asr", date: "2026-12-15" },
    { now: "2026-12-15T19:00:00+07:00", prayer: "isha", date: "2026-12-15" },
    { now: "2026-12-15T20:00:00+07:00", prayer: "fajr", date: "2026-12-16" },
  ] as const)("Jakarta at $now: $prayer $date", ({ now, prayer, date }) => {
    const result = nextPrayer(CITIES.Jakarta, new Date(now));
    expect(result.prayer).toBe(prayer);
    expect(result.date).toBe(date);
    expect(result.at.getTime()).toBeGreaterThan(new Date(now).getTime());
  });

  it("uses the Place-local date, not the runtime date", () => {
    // 23:30 WIB 15 Dec = 00:30 WITA 16 Dec: the next Fajr in Makassar falls on 16 Dec.
    const result = nextPrayer(CITIES.Makassar, new Date("2026-12-15T23:30:00+07:00"));
    expect(result).toMatchObject({ prayer: "fajr", date: "2026-12-16" });
  });
});
