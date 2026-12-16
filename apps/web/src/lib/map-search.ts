import { PLACE_KIND_LABEL } from "@workspace/db/label";
import type { OsmKind } from "@workspace/db/osm";

import type { Inputs, Outputs } from "@/lib/orpc";

import { MAX_BOUNDS_ZOOM, type MapFocus, type Point } from "./map/focus";
import type { AddressResult } from "./photon";
import { formatDistance } from "./place";

/** One `search.places` result: a Place already in Masjid Connect. */
export type PlaceSearchResult = Outputs["search"]["places"][number];

/** A result selectable in the search box: one of our Places, or an address from Photon. */
export type MapSearchResult =
  | { kind: "place"; place: PlaceSearchResult }
  | { kind: "address"; address: AddressResult };

/**
 * Search starts after this many characters (after trim). Copy of the `q` input minimum of
 * `search.places` (`packages/api/src/search/router.ts`); web uses `@workspace/api` for types only.
 */
export const MIN_CHARS = 3;

/** Typing pause before searching. */
export const DEBOUNCE_MS = 300;

/** Map center rounding in the cache key: 2 decimals, about 1 km. */
const MIDDLE_DECIMALS = 100;

const round = (x: number) => Math.round(x * MIDDLE_DECIMALS) / MIDDLE_DECIMALS;

/**
 * Search input from the box text and the map center, or null while the text is too short.
 * The center is rounded so a small map pan reuses the same cached results.
 */
export function searchQuery(text: string, center: Point): Inputs["search"]["places"] | null {
  const q = text.trim();
  if (q.length < MIN_CHARS) return null;
  return { q, center: { lat: round(center.lat), lng: round(center.lng) } };
}

/** Second line of a Place result: its address, or "Masjid · 1,2 km" when there is none. */
export function placeSecondLine(
  place: Pick<PlaceSearchResult, "kind" | "address">,
  distanceMeters: number,
): string {
  const address = place.address?.trim();
  if (address) return address;
  return `${PLACE_KIND_LABEL[place.kind]} · ${formatDistance(distanceMeters)}`;
}

/** Place results shown. Copy of `MAP_BOX_LIMIT` in `packages/api/src/search/router.ts`. */
const PLACE_LIMIT = 3;
/** Address results shown, after Place duplicates are dropped. */
const ADDRESS_LIMIT = 5;
/** Zoom when flying to a single point (a Place, or an address without area bounds). */
export const POINT_ZOOM = 18;

const osmKey = (osm: { type: string; id: number }) => `${osm.type}/${osm.id}`;

/**
 * One list for the search box: Places first, then addresses. Addresses whose OSM object is
 * already one of the listed Places (OSM import) are dropped, so nothing shows twice.
 */
export function mergeResults(
  places: PlaceSearchResult[],
  addresses: AddressResult[],
): MapSearchResult[] {
  const placeList = places.slice(0, PLACE_LIMIT);
  const alreadyExists = new Set(
    placeList.flatMap((place) => (place.osm ? [osmKey(place.osm)] : [])),
  );
  const addressList = addresses
    .filter((address) => !address.osm || !alreadyExists.has(osmKey(address.osm)))
    .slice(0, ADDRESS_LIMIT);
  return [
    ...placeList.map((place) => ({ kind: "place" as const, place })),
    ...addressList.map((address) => ({ kind: "address" as const, address })),
  ];
}

/** Place proposal fields from an OSM mosque/musalla that is not a Place yet. */
export interface PlaceSuggestion {
  name: string;
  kind: OsmKind;
}

/**
 * What the page does when a result is picked: where the map moves, the selected Place, and
 * the suggested name + kind for the Place proposal form.
 */
export interface SelectAction {
  focus: MapFocus;
  place: { id: string; name: string } | null;
  suggestion: PlaceSuggestion | null;
}

/**
 * Place: fly there and select it. Address: fit to its area bounds, or fly to its point. An
 * address that is an Islamic place of worship also carries a suggested name + kind.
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
