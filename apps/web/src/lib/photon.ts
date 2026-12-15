/**
 * Klien Photon (geocoder OSM) untuk hasil alamat di kotak pencarian peta. Dipanggil langsung
 * dari browser, tanpa proxy API, supaya batas wajar Photon publik dihitung per IP Pengguna
 * (ADR 0001). Modul ini murni kecuali `cariAlamat`; test memakai fixture, bukan jaringan.
 * Format respons: https://github.com/komoot/photon/blob/master/docs/api-v1.md
 */

import { namaTempatIbadahIslam, tebakJenisOsm } from "@workspace/db/osm";

import type { Batas } from "./peta/fokus";

type Titik = { lat: number; lng: number };

/** Kueri yang sama dengan `cari.tempat` (lihat `kueriCari`), supaya kunci cache-nya sama. */
export interface KueriAlamat {
  q: string;
  tengah: Titik;
}

/** Wilayah Indonesia (minLon,minLat,maxLon,maxLat): hasil di negara lain tidak dicari. */
const BBOX_INDONESIA = "94.5,-11.5,141.5,6.5";

/** Lebih dari 5 yang tampil, supaya tetap tersisa 5 setelah duplikat Tempat dibuang. */
const BATAS_PHOTON = 8;

/** URL `/api` Photon untuk kueri ini, atau null bila base URL kosong (pencarian alamat mati). */
export function urlCariAlamat(baseUrl: string, kueri: KueriAlamat): string | null {
  const base = baseUrl.trim();
  if (!base) return null;
  const url = new URL("api", base.endsWith("/") ? base : `${base}/`);
  url.searchParams.set("q", kueri.q);
  url.searchParams.set("lat", String(kueri.tengah.lat));
  url.searchParams.set("lon", String(kueri.tengah.lng));
  url.searchParams.set("bbox", BBOX_INDONESIA);
  url.searchParams.set("limit", String(BATAS_PHOTON));
  // Nama lokal di OSM ("Jalan Raya Margonda"), bukan terjemahan dari Accept-Language browser.
  url.searchParams.set("lang", "default");
  return url.toString();
}

/**
 * Cari alamat di Photon. Kosong bila base URL kosong (pencarian alamat mati). Status selain 2xx
 * (misal 429 saat di-throttle) dilempar sebagai error, supaya kotak pencarian menampilkannya.
 */
export async function cariAlamat(
  baseUrl: string,
  kueri: KueriAlamat,
  signal?: AbortSignal,
): Promise<HasilAlamat[]> {
  const url = urlCariAlamat(baseUrl, kueri);
  if (!url) return [];
  const respons = await fetch(url, { signal });
  if (!respons.ok) throw new Error(`Photon ${respons.status}`);
  return bacaHasilAlamat(await respons.json());
}

/** Satu hasil alamat dari Photon: jalan, perumahan, kelurahan, gedung, atau patokan. */
export interface HasilAlamat {
  nama: string;
  /** Bagian alamat dari yang spesifik ke yang umum, tanpa pengulangan; bisa kosong. */
  alamat: string;
  titik: Titik;
  /** `extent` Photon, untuk area seperti jalan, perumahan, atau kelurahan. */
  batas: Batas | null;
  /** Objek OSM-nya, untuk membuang hasil yang sudah menjadi Tempat (impor OSM). */
  osm: { tipe: "node" | "way" | "relation"; id: number } | null;
  /** Tebakan Jenis bila objeknya tempat ibadah Islam; null untuk jalan, toko, area, dst. */
  jenis: "masjid" | "musholla" | null;
}

const TIPE_OSM = { N: "node", W: "way", R: "relation" } as const;

/** Properti GeocodeJSON yang dipakai. Semua opsional: respons dari luar tidak dipercaya. */
interface PropertiPhoton {
  name?: unknown;
  osm_type?: unknown;
  osm_id?: unknown;
  osm_key?: unknown;
  osm_value?: unknown;
  housenumber?: unknown;
  street?: unknown;
  locality?: unknown;
  district?: unknown;
  city?: unknown;
  county?: unknown;
  state?: unknown;
  extent?: unknown;
  extra?: unknown;
}

const teks = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
const angka = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** Fitur GeoJSON Photon menjadi hasil alamat. Fitur yang tidak terbaca dibuang. */
export function bacaHasilAlamat(respons: unknown): HasilAlamat[] {
  const fitur = (respons as { features?: unknown } | null)?.features;
  if (!Array.isArray(fitur)) return [];
  return fitur.flatMap((f) => {
    const hasil = bacaFitur(f);
    return hasil ? [hasil] : [];
  });
}

function bacaFitur(f: unknown): HasilAlamat | null {
  const { geometry, properties } = (f ?? {}) as { geometry?: unknown; properties?: unknown };
  const koordinat = (geometry as { coordinates?: unknown } | undefined)?.coordinates;
  if (!Array.isArray(koordinat)) return null;
  const [lng, lat] = koordinat.map(angka);
  if (lng == null || lat == null) return null;
  const p = (properties ?? {}) as PropertiPhoton;

  const jalan = barisJalan(p);
  const nama = teks(p.name) ?? jalan ?? teks(p.district) ?? teks(p.city);
  if (!nama) return null;

  return {
    nama,
    alamat: barisAlamat(nama, [
      jalan,
      rtRw(p.locality) ? null : teks(p.locality),
      teks(p.district),
      teks(p.city),
      teks(p.county),
      teks(p.state),
    ]),
    titik: { lat, lng },
    batas: bacaBatas(p.extent),
    osm: bacaOsm(p),
    jenis: tempatIbadahIslam(p, nama) ? tebakJenisOsm(nama) : null,
  };
}

/** "Jalan Raya Bogor No. 12", "Jalan Raya Bogor", atau null. */
function barisJalan(p: PropertiPhoton): string | null {
  const jalan = teks(p.street);
  const nomor = teks(p.housenumber);
  return jalan && nomor ? `${jalan} No. ${nomor}` : jalan;
}

/** Locality "RW 08" atau "RT 03" tidak membantu membaca alamat. */
const rtRw = (x: unknown) => /^r[tw]\.?\s*\d+$/i.test(teks(x) ?? "");

/** Bagian alamat digabung koma, tanpa bagian yang berulang atau sama dengan nama. */
function barisAlamat(nama: string, bagian: (string | null)[]): string {
  const sudah = new Set([nama.toLowerCase()]);
  const hasil: string[] = [];
  for (const b of bagian) {
    if (!b || sudah.has(b.toLowerCase())) continue;
    sudah.add(b.toLowerCase());
    hasil.push(b);
  }
  return hasil.join(", ");
}

/** `extent` Photon: [barat, utara, timur, selatan]. Diurutkan ulang supaya tahan urutan lain. */
function bacaBatas(extent: unknown): Batas | null {
  if (!Array.isArray(extent) || extent.length !== 4) return null;
  const [lng1, lat1, lng2, lat2] = extent.map(angka);
  if (lng1 == null || lat1 == null || lng2 == null || lat2 == null) return null;
  return {
    barat: Math.min(lng1, lng2),
    selatan: Math.min(lat1, lat2),
    timur: Math.max(lng1, lng2),
    utara: Math.max(lat1, lat2),
  };
}

function bacaOsm(p: PropertiPhoton): HasilAlamat["osm"] {
  const tipe = TIPE_OSM[p.osm_type as keyof typeof TIPE_OSM];
  const id = angka(p.osm_id);
  return tipe && id != null ? { tipe, id } : null;
}

/**
 * Tempat ibadah Islam: `building=mosque`, atau `amenity=place_of_worship` yang `religion`-nya
 * muslim. Photon publik biasanya tidak membawa tag `religion`; bila tidak ada, namanya yang
 * menentukan (gereja dan pura juga `place_of_worship`).
 */
function tempatIbadahIslam(p: PropertiPhoton, nama: string): boolean {
  if (p.osm_key === "building" && p.osm_value === "mosque") return true;
  if (p.osm_key !== "amenity" || p.osm_value !== "place_of_worship") return false;
  const agama = teks((p.extra as { religion?: unknown } | null | undefined)?.religion);
  return agama ? agama === "muslim" : namaTempatIbadahIslam(nama);
}
