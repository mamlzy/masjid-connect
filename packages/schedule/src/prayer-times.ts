import { CalculationParameters, Coordinates, Madhab, PrayerTimes, Rounding } from "adhan";

import { addDays, type DateOption } from "./dates.ts";
import { instantToLocalTime, localDate, type Time, type TimeZone } from "./time-zones.ts";

export type PrayerName = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";

/** Urutan sholat wajib dalam sehari. */
export const PRAYERS: readonly PrayerName[] = ["fajr", "dhuhr", "asr", "maghrib", "isha"];

export type PrayerTime = {
  /** Jam lokal Tempat. */
  time: Time;
  /** Waktu absolut. */
  at: Date;
};

export type PrayerSchedule = Record<PrayerName, PrayerTime>;

export type PrayerLocation = { lat: number; lng: number; timeZone: TimeZone };

function parameterKemenag(): CalculationParameters {
  // adhan tidak punya preset Kemenag: sudut Subuh 20°, Isya 18°, Ashar mazhab Syafi'i.
  const params = new CalculationParameters("Other", 20, 18);
  params.madhab = Madhab.Shafi;
  // Ihtiyat (pengaman) ala Kemenag: +2 menit, Dzuhur +3 menit; jam dibulatkan ke atas.
  params.methodAdjustments = { fajr: 2, sunrise: 0, dhuhr: 3, asr: 2, maghrib: 2, isha: 2 };
  params.rounding = Rounding.Up;
  return params;
}

/** Jadwal sholat di lokasi Tempat pada tanggal lokal Tempat itu. */
export function prayerSchedule(location: PrayerLocation, date: DateOption): PrayerSchedule {
  const [y, m, d] = date.split("-").map(Number);
  // adhan membaca tanggal dari kolom kalender lokal runtime dan mengabaikan jamnya.
  const pt = new PrayerTimes(
    new Coordinates(location.lat, location.lng),
    new Date(y!, m! - 1, d!),
    parameterKemenag(),
  );
  const timing = (w: Date): PrayerTime => ({
    time: instantToLocalTime(w, location.timeZone),
    at: w,
  });
  return {
    fajr: timing(pt.fajr),
    dhuhr: timing(pt.dhuhr),
    asr: timing(pt.asr),
    maghrib: timing(pt.maghrib),
    isha: timing(pt.isha),
  };
}

export type NextPrayer = PrayerTime & { prayer: PrayerName; date: DateOption };

/**
 * Sholat wajib pertama yang waktunya setelah `sekarang` di lokasi itu. Selepas Isya,
 * hasilnya Subuh esok hari (tanggal lokal Tempat).
 */
export function nextPrayer(location: PrayerLocation, now: Date): NextPrayer {
  const today = localDate(now, location.timeZone);
  for (const date of [today, addDays(today, 1)]) {
    const schedule = prayerSchedule(location, date);
    const prayer = PRAYERS.find((s) => schedule[s].at > now);
    if (prayer) return { prayer, date, ...schedule[prayer] };
  }
  throw new Error("Tidak ada sholat dalam dua hari ke depan");
}
