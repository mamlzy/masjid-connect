import type { Inputs, Outputs } from "@/lib/orpc";

import { formatJarak, NAMA_JENIS_TEMPAT } from "./tempat";

/** Satu hasil `cari.tempat`: Tempat yang sudah ada di Masjid Connect. */
export type HasilTempatCari = Outputs["cari"]["tempat"][number];

/** Hasil yang bisa dipilih di kotak pencarian. #27 menambah varian alamat (Photon). */
export type HasilCariLokasi = { jenis: "tempat"; tempat: HasilTempatCari };

type Titik = { lat: number; lng: number };

/** Teks mulai dicari setelah sekian karakter (setelah trim), sama dengan `cari.tempat`. */
export const MIN_KARAKTER = 3;

/** Jeda mengetik sebelum mencari. */
export const DEBOUNCE_MS = 300;

/** Pembulatan tengah peta di kunci cache: 2 desimal, sekitar 1 km. */
const DESIMAL_TENGAH = 100;

const bulatkan = (x: number) => Math.round(x * DESIMAL_TENGAH) / DESIMAL_TENGAH;

/**
 * Input pencarian dari teks kotak dan tengah peta, atau null bila teks belum cukup.
 * Tengah dibulatkan supaya geser peta sedikit memakai hasil cache yang sama.
 */
export function kueriCari(teks: string, tengah: Titik): Inputs["cari"]["tempat"] | null {
  const q = teks.trim();
  if (q.length < MIN_KARAKTER) return null;
  return { q, tengah: { lat: bulatkan(tengah.lat), lng: bulatkan(tengah.lng) } };
}

/** Baris kedua hasil Tempat: alamatnya, atau "Masjid · 1,2 km" bila alamat kosong. */
export function barisKeduaTempat(
  tempat: Pick<HasilTempatCari, "jenis" | "alamat">,
  jarakMeter: number,
): string {
  const alamat = tempat.alamat?.trim();
  if (alamat) return alamat;
  return `${NAMA_JENIS_TEMPAT[tempat.jenis]} · ${formatJarak(jarakMeter)}`;
}
