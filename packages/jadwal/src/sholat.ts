import { CalculationParameters, Coordinates, Madhab, PrayerTimes, Rounding } from "adhan";

import type { Tanggal } from "./tanggal.ts";
import { instanKeJamLokal, type Jam, type ZonaWaktu } from "./zona.ts";

export type NamaSholat = "subuh" | "dzuhur" | "ashar" | "maghrib" | "isya";

/** Urutan sholat wajib dalam sehari. */
export const SHOLAT: readonly NamaSholat[] = ["subuh", "dzuhur", "ashar", "maghrib", "isya"];

export type WaktuSholat = {
  /** Jam lokal Tempat. */
  jam: Jam;
  /** Waktu absolut. */
  waktu: Date;
};

export type JadwalSholat = Record<NamaSholat, WaktuSholat>;

export type LokasiSholat = { lat: number; lng: number; zonaWaktu: ZonaWaktu };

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
export function jadwalSholat(lokasi: LokasiSholat, tanggal: Tanggal): JadwalSholat {
  const [y, m, d] = tanggal.split("-").map(Number);
  // adhan membaca tanggal dari kolom kalender lokal runtime dan mengabaikan jamnya.
  const pt = new PrayerTimes(
    new Coordinates(lokasi.lat, lokasi.lng),
    new Date(y!, m! - 1, d!),
    parameterKemenag(),
  );
  const waktu = (w: Date): WaktuSholat => ({
    jam: instanKeJamLokal(w, lokasi.zonaWaktu),
    waktu: w,
  });
  return {
    subuh: waktu(pt.fajr),
    dzuhur: waktu(pt.dhuhr),
    ashar: waktu(pt.asr),
    maghrib: waktu(pt.maghrib),
    isya: waktu(pt.isha),
  };
}
