import { CalculationParameters, Coordinates, Madhab, PrayerTimes, Rounding } from "adhan";

import { addDays, type LocalDate } from "./dates.ts";
import { instantToLocalTime, localDate, type Time, type TimeZone } from "./time-zones.ts";

export type PrayerName = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";

/** Order of the obligatory prayers in a day. */
export const PRAYERS: readonly PrayerName[] = ["fajr", "dhuhr", "asr", "maghrib", "isha"];

export type PrayerTime = {
  /** Place local time. */
  time: Time;
  /** Absolute time. */
  at: Date;
};

export type PrayerSchedule = Record<PrayerName, PrayerTime>;

export type PrayerLocation = { lat: number; lng: number; timeZone: TimeZone };

function parameterKemenag(): CalculationParameters {
  // adhan has no Kemenag preset: Fajr angle 20°, Isha 18°, Asr per the Shafi'i madhab.
  const params = new CalculationParameters("Other", 20, 18);
  params.madhab = Madhab.Shafi;
  // Kemenag-style ihtiyat (safety margin): +2 minutes, Dhuhr +3 minutes; times rounded up.
  params.methodAdjustments = { fajr: 2, sunrise: 0, dhuhr: 3, asr: 2, maghrib: 2, isha: 2 };
  params.rounding = Rounding.Up;
  return params;
}

/** Prayer schedule at the Place's location on that Place-local date. */
export function prayerSchedule(location: PrayerLocation, date: LocalDate): PrayerSchedule {
  const [y, m, d] = date.split("-").map(Number);
  // adhan reads the date from the runtime-local calendar fields and ignores the time.
  const pt = new PrayerTimes(
    new Coordinates(location.lat, location.lng),
    new Date(y!, m! - 1, d!),
    parameterKemenag(),
  );
  const timing = (at: Date): PrayerTime => ({
    time: instantToLocalTime(at, location.timeZone),
    at: at,
  });
  return {
    fajr: timing(pt.fajr),
    dhuhr: timing(pt.dhuhr),
    asr: timing(pt.asr),
    maghrib: timing(pt.maghrib),
    isha: timing(pt.isha),
  };
}

export type NextPrayer = PrayerTime & { prayer: PrayerName; date: LocalDate };

/**
 * The first obligatory prayer whose time is after `now` at that location. After Isha,
 * the result is the next day's Fajr (Place-local date).
 */
export function nextPrayer(location: PrayerLocation, now: Date): NextPrayer {
  const today = localDate(now, location.timeZone);
  for (const date of [today, addDays(today, 1)]) {
    const schedule = prayerSchedule(location, date);
    const prayer = PRAYERS.find((name) => schedule[name].at > now);
    if (prayer) return { prayer, date, ...schedule[prayer] };
  }
  throw new Error("No prayer in the next two days");
}
