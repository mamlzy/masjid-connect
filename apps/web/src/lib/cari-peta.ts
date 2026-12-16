import { PLACE_KIND_LABEL } from "@workspace/db/label";
import type { JenisOsm } from "@workspace/db/osm";

import type { Inputs, Outputs } from "@/lib/orpc";

import { ZOOM_MAKS_BATAS, type FokusPeta, type Titik } from "./peta/fokus";
import type { HasilAlamat } from "./photon";
import { formatJarak } from "./tempat";

/** Satu hasil `cari.tempat`: Tempat yang sudah ada di Masjid Connect. */
export type HasilTempatCari = Outputs["cari"]["tempat"][number];

/** Hasil yang bisa dipilih di kotak pencarian: Tempat sendiri, atau alamat dari Photon. */
export type HasilCariPeta =
  | { jenis: "tempat"; tempat: HasilTempatCari }
  | { jenis: "alamat"; alamat: HasilAlamat };

/**
 * Teks mulai dicari setelah sekian karakter (setelah trim). Salinan minimum input `q`
 * `cari.tempat` (`packages/api/src/cari/router.ts`); web memakai `@workspace/api` hanya untuk tipe.
 */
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
  return `${PLACE_KIND_LABEL[tempat.jenis]} · ${formatJarak(jarakMeter)}`;
}

/** Hasil Tempat yang tampil. Salinan `BATAS_KOTAK_PETA` di `packages/api/src/cari/router.ts`. */
const BATAS_TEMPAT = 3;
/** Hasil alamat yang tampil, setelah duplikat Tempat dibuang. */
const BATAS_ALAMAT = 5;
/** Zoom saat terbang ke satu titik (Tempat, atau alamat tanpa batas area). */
export const ZOOM_TITIK = 18;

const kunciOsm = (osm: { tipe: string; id: number }) => `${osm.tipe}/${osm.id}`;

/**
 * Satu daftar untuk kotak pencarian: Tempat dulu, lalu alamat. Alamat yang objek OSM-nya
 * sudah menjadi salah satu Tempat di daftar (impor OSM) dibuang, supaya tidak muncul dua kali.
 */
export function gabungHasil(tempat: HasilTempatCari[], alamat: HasilAlamat[]): HasilCariPeta[] {
  const daftarTempat = tempat.slice(0, BATAS_TEMPAT);
  const sudahAda = new Set(daftarTempat.flatMap((t) => (t.osm ? [kunciOsm(t.osm)] : [])));
  const daftarAlamat = alamat
    .filter((a) => !a.osm || !sudahAda.has(kunciOsm(a.osm)))
    .slice(0, BATAS_ALAMAT);
  return [
    ...daftarTempat.map((t) => ({ jenis: "tempat" as const, tempat: t })),
    ...daftarAlamat.map((a) => ({ jenis: "alamat" as const, alamat: a })),
  ];
}

/** Isian Usulkan Tempat dari masjid/musholla OSM yang belum menjadi Tempat. */
export interface SaranTempat {
  nama: string;
  jenis: JenisOsm;
}

/**
 * Yang dilakukan halaman saat hasil dipilih: ke mana peta bergerak, Tempat yang dipilih,
 * dan saran Nama + Jenis untuk formulir Usulkan Tempat.
 */
export interface AksiPilih {
  fokus: FokusPeta;
  tempat: { id: string; nama: string } | null;
  saran: SaranTempat | null;
}

/**
 * Tempat: terbang ke sana dan pilih. Alamat: sesuaikan ke batas areanya, atau terbang ke
 * titiknya. Alamat yang merupakan tempat ibadah Islam juga membawa saran Nama + Jenis.
 */
export function aksiPilih(hasil: HasilCariPeta): AksiPilih {
  if (hasil.jenis === "tempat") {
    const { id, nama, lokasi } = hasil.tempat;
    return { fokus: { ...lokasi, zoom: ZOOM_TITIK }, tempat: { id, nama }, saran: null };
  }
  const { batas, titik, nama, jenis } = hasil.alamat;
  return {
    fokus: batas ? { batas, zoomMaks: ZOOM_MAKS_BATAS } : { ...titik, zoom: ZOOM_TITIK },
    tempat: null,
    saran: jenis ? { nama, jenis } : null,
  };
}
