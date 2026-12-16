import { CalculationMethod, Coordinates, PrayerTimes } from "adhan";

import type { DateOption } from "./dates.ts";
import { prayerSchedule, type PrayerLocation } from "./prayer-times.ts";
import { instantToLocalTime, type Time } from "./time-zones.ts";

/** Part of the day by prayer times, for the My Lectures timeline. */
export type TimeGroup = "fajr" | "morning" | "asr" | "maghrib" | "isha";

/** Order of the groups within a day. */
export const TIME_GROUPS: readonly TimeGroup[] = ["fajr", "morning", "asr", "maghrib", "isha"];

const NAMES: Record<TimeGroup, string> = {
  fajr: "Ba'da Subuh",
  morning: "Pagi – Siang",
  asr: "Ba'da Ashar",
  maghrib: "Ba'da Maghrib",
  isha: "Ba'da Isya",
};

export function timeGroupName(group: TimeGroup): string {
  return NAMES[group];
}

/**
 * Time group for an Occurrence starting at `time` (Place local) on `date`.
 * The boundaries are the prayer times at that Place's location: ba'da Subuh until sunrise,
 * morning–midday (including ba'da Dzuhur) until Asr, then Asr, Maghrib, Isha.
 * Occurrences before Fajr go into ba'da Subuh, since it is the earliest group.
 */
export function timeGroup(location: PrayerLocation, date: DateOption, time: Time): TimeGroup {
  const prayer = prayerSchedule(location, date);
  if (time >= prayer.isha.time) return "isha";
  if (time >= prayer.maghrib.time) return "maghrib";
  if (time >= prayer.asr.time) return "asr";
  if (time >= sunrise(location, date)) return "morning";
  return "fajr";
}

/** Place-local sunrise time (independent of the Fajr/Isha angles). */
function sunrise(location: PrayerLocation, date: DateOption): Time {
  const [y, m, d] = date.split("-").map(Number);
  const pt = new PrayerTimes(
    new Coordinates(location.lat, location.lng),
    new Date(y!, m! - 1, d!),
    CalculationMethod.Other(),
  );
  return instantToLocalTime(pt.sunrise, location.timeZone);
}
