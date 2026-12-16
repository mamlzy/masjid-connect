/**
 * Klien Photon (geocoder OSM) untuk hasil alamat di kotak pencarian peta. Dipanggil langsung
 * dari browser, tanpa proxy API, supaya batas wajar Photon publik dihitung per IP Pengguna
 * (ADR 0001). Modul ini murni kecuali `cariAlamat`; test memakai fixture, bukan jaringan.
 * Format respons: https://github.com/komoot/photon/blob/master/docs/api-v1.md
 */

import { islamicWorshipPlaceName, guessOsmKind, type OsmKind } from "@workspace/db/osm";

import type { Bounds, Point } from "./peta/fokus";

/** Kueri yang sama dengan `cari.tempat` (lihat `kueriCari`), supaya kunci cache-nya sama. */
export interface AddressQuery {
  q: string;
  center: Point;
}

/** Wilayah Indonesia (minLon,minLat,maxLon,maxLat): hasil di negara lain tidak dicari. */
const BBOX_INDONESIA = "94.5,-11.5,141.5,6.5";

/** Lebih dari 5 yang tampil, supaya tetap tersisa 5 setelah duplikat Tempat dibuang. */
const PHOTON_LIMIT = 8;

/** URL `/api` Photon untuk kueri ini, atau null bila base URL kosong (pencarian alamat mati). */
export function addressSearchUrl(baseUrl: string, query: AddressQuery): string | null {
  const base = baseUrl.trim();
  if (!base) return null;
  const url = new URL("api", base.endsWith("/") ? base : `${base}/`);
  url.searchParams.set("q", query.q);
  url.searchParams.set("lat", String(query.center.lat));
  url.searchParams.set("lon", String(query.center.lng));
  url.searchParams.set("bbox", BBOX_INDONESIA);
  url.searchParams.set("limit", String(PHOTON_LIMIT));
  // Nama lokal di OSM ("Jalan Raya Margonda"), bukan terjemahan dari Accept-Language browser.
  url.searchParams.set("lang", "default");
  return url.toString();
}

/**
 * Cari alamat di Photon. Kosong bila base URL kosong (pencarian alamat mati). Status selain 2xx
 * (misal 429 saat di-throttle) dilempar sebagai error, supaya kotak pencarian menampilkannya.
 */
export async function searchAddresses(
  baseUrl: string,
  query: AddressQuery,
  signal?: AbortSignal,
): Promise<AddressResult[]> {
  const url = addressSearchUrl(baseUrl, query);
  if (!url) return [];
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Photon ${response.status}`);
  return readAddressResult(await response.json());
}

/** Satu hasil alamat dari Photon: jalan, perumahan, kelurahan, gedung, atau patokan. */
export interface AddressResult {
  name: string;
  /** Bagian alamat dari yang spesifik ke yang umum, tanpa pengulangan; bisa kosong. */
  address: string;
  point: Point;
  /** `extent` Photon, untuk area seperti jalan, perumahan, atau kelurahan. */
  bounds: Bounds | null;
  /** Objek OSM-nya, untuk membuang hasil yang sudah menjadi Tempat (impor OSM). */
  osm: { type: "node" | "way" | "relation"; id: number } | null;
  /** Tebakan Jenis bila objeknya tempat ibadah Islam; null untuk jalan, toko, area, dst. */
  kind: OsmKind | null;
}

const OSM_TYPES = { N: "node", W: "way", R: "relation" } as const;

/** Properti GeocodeJSON yang dipakai. Semua opsional: respons dari luar tidak dipercaya. */
interface PhotonProperties {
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

const text = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
const finiteNumber = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** Fitur GeoJSON Photon menjadi hasil alamat. Fitur yang tidak terbaca dibuang. */
export function readAddressResult(response: unknown): AddressResult[] {
  const feature = (response as { features?: unknown } | null)?.features;
  if (!Array.isArray(feature)) return [];
  return feature.flatMap((f) => {
    const result = readFeature(f);
    return result ? [result] : [];
  });
}

function readFeature(f: unknown): AddressResult | null {
  const { geometry, properties } = (f ?? {}) as { geometry?: unknown; properties?: unknown };
  const coordinates = (geometry as { coordinates?: unknown } | undefined)?.coordinates;
  if (!Array.isArray(coordinates)) return null;
  const [lng, lat] = coordinates.map(finiteNumber);
  if (lng == null || lat == null) return null;
  const p = (properties ?? {}) as PhotonProperties;

  const street = streetLine(p);
  const name = text(p.name) ?? street ?? text(p.district) ?? text(p.city);
  if (!name) return null;

  return {
    name,
    address: addressLine(name, [
      street,
      rtRw(p.locality) ? null : text(p.locality),
      text(p.district),
      text(p.city),
      text(p.county),
      text(p.state),
    ]),
    point: { lat, lng },
    bounds: readBounds(p.extent),
    osm: readOsm(p),
    kind: islamicWorshipPlace(p, name) ? guessOsmKind(name) : null,
  };
}

/** "Jalan Raya Bogor No. 12", "Jalan Raya Bogor", atau null. */
function streetLine(p: PhotonProperties): string | null {
  const street = text(p.street);
  const houseNumber = text(p.housenumber);
  return street && houseNumber ? `${street} No. ${houseNumber}` : street;
}

/** Locality "RW 08" atau "RT 03" tidak membantu membaca alamat. */
const rtRw = (x: unknown) => /^r[tw]\.?\s*\d+$/i.test(text(x) ?? "");

/** Bagian alamat digabung koma, tanpa bagian yang berulang atau sama dengan nama. */
function addressLine(name: string, sections: (string | null)[]): string {
  const seen = new Set([name.toLowerCase()]);
  const result: string[] = [];
  for (const b of sections) {
    if (!b || seen.has(b.toLowerCase())) continue;
    seen.add(b.toLowerCase());
    result.push(b);
  }
  return result.join(", ");
}

/** `extent` Photon: [barat, utara, timur, selatan]. Diurutkan ulang supaya tahan urutan lain. */
function readBounds(extent: unknown): Bounds | null {
  if (!Array.isArray(extent) || extent.length !== 4) return null;
  const [lng1, lat1, lng2, lat2] = extent.map(finiteNumber);
  if (lng1 == null || lat1 == null || lng2 == null || lat2 == null) return null;
  return {
    west: Math.min(lng1, lng2),
    south: Math.min(lat1, lat2),
    east: Math.max(lng1, lng2),
    north: Math.max(lat1, lat2),
  };
}

function readOsm(p: PhotonProperties): AddressResult["osm"] {
  const type = OSM_TYPES[p.osm_type as keyof typeof OSM_TYPES];
  const id = finiteNumber(p.osm_id);
  return type && id != null ? { type, id } : null;
}

/**
 * Tempat ibadah Islam: `building=mosque`, atau `amenity=place_of_worship` yang `religion`-nya
 * muslim. Photon publik biasanya tidak membawa tag `religion`; bila tidak ada, namanya yang
 * menentukan (gereja dan pura juga `place_of_worship`).
 */
function islamicWorshipPlace(p: PhotonProperties, name: string): boolean {
  if (p.osm_key === "building" && p.osm_value === "mosque") return true;
  if (p.osm_key !== "amenity" || p.osm_value !== "place_of_worship") return false;
  const religion = text((p.extra as { religion?: unknown } | null | undefined)?.religion);
  return religion ? religion === "muslim" : islamicWorshipPlaceName(name);
}
