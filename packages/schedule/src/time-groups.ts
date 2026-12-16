import { CalculationMethod, Coordinates, PrayerTimes } from "adhan";

import type { DateOption } from "./dates.ts";
import { prayerSchedule, type PrayerLocation } from "./prayer-times.ts";
import { instantToLocalTime, type Time } from "./time-zones.ts";

/** Bagian hari menurut waktu sholat, untuk timeline Kajianku. */
export type TimeGroup = "fajr" | "morning" | "asr" | "maghrib" | "isha";

/** Urutan kelompok dalam sehari. */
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
 * Kelompok waktu untuk Sesi yang mulai pukul `jam` (lokal Tempat) pada `tanggal`.
 * Batasnya waktu sholat di lokasi Tempat itu: ba'da Subuh sampai matahari terbit,
 * pagi–siang (termasuk ba'da Dzuhur) sampai Ashar, lalu Ashar, Maghrib, Isya.
 * Sesi sebelum Subuh masuk ba'da Subuh, karena itu kelompok paling awal.
 */
export function timeGroup(location: PrayerLocation, date: DateOption, time: Time): TimeGroup {
  const prayer = prayerSchedule(location, date);
  if (time >= prayer.isha.time) return "isha";
  if (time >= prayer.maghrib.time) return "maghrib";
  if (time >= prayer.asr.time) return "asr";
  if (time >= sunrise(location, date)) return "morning";
  return "fajr";
}

/** Jam matahari terbit lokal Tempat (tidak bergantung sudut Subuh/Isya). */
function sunrise(location: PrayerLocation, date: DateOption): Time {
  const [y, m, d] = date.split("-").map(Number);
  const pt = new PrayerTimes(
    new Coordinates(location.lat, location.lng),
    new Date(y!, m! - 1, d!),
    CalculationMethod.Other(),
  );
  return instantToLocalTime(pt.sunrise, location.timeZone);
}
