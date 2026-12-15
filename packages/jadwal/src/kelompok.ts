import { CalculationMethod, Coordinates, PrayerTimes } from "adhan";

import { jadwalSholat, type LokasiSholat } from "./sholat.ts";
import type { Tanggal } from "./tanggal.ts";
import { instanKeJamLokal, type Jam } from "./zona.ts";

/** Bagian hari menurut waktu sholat, untuk timeline Kajianku. */
export type KelompokWaktu = "subuh" | "pagi_siang" | "ashar" | "maghrib" | "isya";

/** Urutan kelompok dalam sehari. */
export const KELOMPOK_WAKTU: readonly KelompokWaktu[] = [
  "subuh",
  "pagi_siang",
  "ashar",
  "maghrib",
  "isya",
];

const NAMA: Record<KelompokWaktu, string> = {
  subuh: "Ba'da Subuh",
  pagi_siang: "Pagi – Siang",
  ashar: "Ba'da Ashar",
  maghrib: "Ba'da Maghrib",
  isya: "Ba'da Isya",
};

export function namaKelompokWaktu(kelompok: KelompokWaktu): string {
  return NAMA[kelompok];
}

/**
 * Kelompok waktu untuk Sesi yang mulai pukul `jam` (lokal Tempat) pada `tanggal`.
 * Batasnya waktu sholat di lokasi Tempat itu: ba'da Subuh sampai matahari terbit,
 * pagi–siang (termasuk ba'da Dzuhur) sampai Ashar, lalu Ashar, Maghrib, Isya.
 * Sesi sebelum Subuh masuk ba'da Subuh, karena itu kelompok paling awal.
 */
export function kelompokWaktu(lokasi: LokasiSholat, tanggal: Tanggal, jam: Jam): KelompokWaktu {
  const sholat = jadwalSholat(lokasi, tanggal);
  if (jam >= sholat.isya.jam) return "isya";
  if (jam >= sholat.maghrib.jam) return "maghrib";
  if (jam >= sholat.ashar.jam) return "ashar";
  if (jam >= terbit(lokasi, tanggal)) return "pagi_siang";
  return "subuh";
}

/** Jam matahari terbit lokal Tempat (tidak bergantung sudut Subuh/Isya). */
function terbit(lokasi: LokasiSholat, tanggal: Tanggal): Jam {
  const [y, m, d] = tanggal.split("-").map(Number);
  const pt = new PrayerTimes(
    new Coordinates(lokasi.lat, lokasi.lng),
    new Date(y!, m! - 1, d!),
    CalculationMethod.Other(),
  );
  return instanKeJamLokal(pt.sunrise, lokasi.zonaWaktu);
}
