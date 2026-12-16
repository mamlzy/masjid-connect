import { PLACE_KIND_LABEL } from "@workspace/db/label";
import type { OsmKind } from "@workspace/db/osm";

import type { Inputs, Outputs } from "@/lib/orpc";

import { MAX_BOUNDS_ZOOM, type MapFocus, type Point } from "./peta/fokus";
import type { AddressResult } from "./photon";
import { formatDistance } from "./tempat";

/** Satu hasil `cari.tempat`: Tempat yang sudah ada di Masjid Connect. */
export type PlaceSearchResult = Outputs["search"]["place"][number];

/** Hasil yang bisa dipilih di kotak pencarian: Tempat sendiri, atau alamat dari Photon. */
export type MapSearchResult =
  | { kind: "place"; place: PlaceSearchResult }
  | { kind: "address"; address: AddressResult };

/**
 * Teks mulai dicari setelah sekian karakter (setelah trim). Salinan minimum input `q`
 * `cari.tempat` (`packages/api/src/cari/router.ts`); web memakai `@workspace/api` hanya untuk tipe.
 */
export const MIN_CHARS = 3;

/** Jeda mengetik sebelum mencari. */
export const DEBOUNCE_MS = 300;

/** Pembulatan tengah peta di kunci cache: 2 desimal, sekitar 1 km. */
const MIDDLE_DECIMALS = 100;

const round = (x: number) => Math.round(x * MIDDLE_DECIMALS) / MIDDLE_DECIMALS;

/**
 * Input pencarian dari teks kotak dan tengah peta, atau null bila teks belum cukup.
 * Tengah dibulatkan supaya geser peta sedikit memakai hasil cache yang sama.
 */
export function searchQuery(text: string, center: Point): Inputs["search"]["place"] | null {
  const q = text.trim();
  if (q.length < MIN_CHARS) return null;
  return { q, center: { lat: round(center.lat), lng: round(center.lng) } };
}

/** Baris kedua hasil Tempat: alamatnya, atau "Masjid · 1,2 km" bila alamat kosong. */
export function placeSecondLine(
  place: Pick<PlaceSearchResult, "kind" | "address">,
  distanceMeters: number,
): string {
  const address = place.address?.trim();
  if (address) return address;
  return `${PLACE_KIND_LABEL[place.kind]} · ${formatDistance(distanceMeters)}`;
}

/** Hasil Tempat yang tampil. Salinan `BATAS_KOTAK_PETA` di `packages/api/src/cari/router.ts`. */
const PLACE_LIMIT = 3;
/** Hasil alamat yang tampil, setelah duplikat Tempat dibuang. */
const ADDRESS_LIMIT = 5;
/** Zoom saat terbang ke satu titik (Tempat, atau alamat tanpa batas area). */
export const POINT_ZOOM = 18;

const osmKey = (osm: { type: string; id: number }) => `${osm.type}/${osm.id}`;

/**
 * Satu daftar untuk kotak pencarian: Tempat dulu, lalu alamat. Alamat yang objek OSM-nya
 * sudah menjadi salah satu Tempat di daftar (impor OSM) dibuang, supaya tidak muncul dua kali.
 */
export function mergeResults(
  places: PlaceSearchResult[],
  address: AddressResult[],
): MapSearchResult[] {
  const placeList = places.slice(0, PLACE_LIMIT);
  const alreadyExists = new Set(placeList.flatMap((t) => (t.osm ? [osmKey(t.osm)] : [])));
  const addressList = address
    .filter((a) => !a.osm || !alreadyExists.has(osmKey(a.osm)))
    .slice(0, ADDRESS_LIMIT);
  return [
    ...placeList.map((t) => ({ kind: "place" as const, place: t })),
    ...addressList.map((a) => ({ kind: "address" as const, address: a })),
  ];
}

/** Isian Usulkan Tempat dari masjid/musholla OSM yang belum menjadi Tempat. */
export interface PlaceSuggestion {
  name: string;
  kind: OsmKind;
}

/**
 * Yang dilakukan halaman saat hasil dipilih: ke mana peta bergerak, Tempat yang dipilih,
 * dan saran Nama + Jenis untuk formulir Usulkan Tempat.
 */
export interface SelectAction {
  focus: MapFocus;
  place: { id: string; name: string } | null;
  suggestion: PlaceSuggestion | null;
}

/**
 * Tempat: terbang ke sana dan pilih. Alamat: sesuaikan ke batas areanya, atau terbang ke
 * titiknya. Alamat yang merupakan tempat ibadah Islam juga membawa saran Nama + Jenis.
 */
export function selectAction(result: MapSearchResult): SelectAction {
  if (result.kind === "place") {
    const { id, name: placeName, location } = result.place;
    return {
      focus: { ...location, zoom: POINT_ZOOM },
      place: { id, name: placeName },
      suggestion: null,
    };
  }
  const { bounds, point, name: title, kind } = result.address;
  return {
    focus: bounds ? { bounds, maxZoom: MAX_BOUNDS_ZOOM } : { ...point, zoom: POINT_ZOOM },
    place: null,
    suggestion: kind ? { name: title, kind } : null,
  };
}
