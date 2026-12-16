/**
 * Photon (OSM geocoder) client for the address results in the map search box. Called straight
 * from the browser, without an API proxy, so public Photon's fair-use limit counts per User IP
 * (ADR 0001). This module is pure except `searchAddresses`; tests use fixtures, not the network.
 * Response format: https://github.com/komoot/photon/blob/master/docs/api-v1.md
 */

import { islamicWorshipPlaceName, guessOsmKind, type OsmKind } from "@workspace/db/osm";

import type { Bounds, Point } from "./map/focus";

/** Same query as `search.places` (see `searchQuery`), so the cache keys match. */
export interface AddressQuery {
  q: string;
  center: Point;
}

/** Indonesia's extent (minLon,minLat,maxLon,maxLat): other countries are not searched. */
const BBOX_INDONESIA = "94.5,-11.5,141.5,6.5";

/** More than the 5 shown, so 5 remain after Place duplicates are dropped. */
const PHOTON_LIMIT = 8;

/** Photon `/api` URL for this query, or null when the base URL is empty (address search off). */
export function addressSearchUrl(baseUrl: string, query: AddressQuery): string | null {
  const base = baseUrl.trim();
  if (!base) return null;
  const url = new URL("api", base.endsWith("/") ? base : `${base}/`);
  url.searchParams.set("q", query.q);
  url.searchParams.set("lat", String(query.center.lat));
  url.searchParams.set("lon", String(query.center.lng));
  url.searchParams.set("bbox", BBOX_INDONESIA);
  url.searchParams.set("limit", String(PHOTON_LIMIT));
  // Local OSM names ("Jalan Raya Margonda"), not translations from the browser's Accept-Language.
  url.searchParams.set("lang", "default");
  return url.toString();
}

/**
 * Search addresses in Photon. Empty when the base URL is empty (address search off). A non-2xx
 * status (e.g. 429 when throttled) is thrown as an error, so the search box shows it.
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

/** One address result from Photon: a street, housing estate, village, building, or landmark. */
export interface AddressResult {
  name: string;
  /** Address parts from specific to general, without repeats; may be empty. */
  address: string;
  point: Point;
  /** Photon `extent`, for areas such as streets, housing estates, or villages. */
  bounds: Bounds | null;
  /** Its OSM object, to drop results that are already a Place (OSM import). */
  osm: { type: "node" | "way" | "relation"; id: number } | null;
  /** Guessed kind when it is an Islamic place of worship; null for streets, shops, areas, etc. */
  kind: OsmKind | null;
}

const OSM_TYPES = { N: "node", W: "way", R: "relation" } as const;

/** GeocodeJSON properties in use. All optional: an outside response is not trusted. */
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

/** Photon GeoJSON features as address results. Unreadable features are dropped. */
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

/** "Jalan Raya Bogor No. 12", "Jalan Raya Bogor", or null. */
function streetLine(p: PhotonProperties): string | null {
  const street = text(p.street);
  const houseNumber = text(p.housenumber);
  return street && houseNumber ? `${street} No. ${houseNumber}` : street;
}

/** A locality like "RW 08" or "RT 03" doesn't help read an address. */
const rtRw = (x: unknown) => /^r[tw]\.?\s*\d+$/i.test(text(x) ?? "");

/** Address parts joined by commas, without parts that repeat or equal the name. */
function addressLine(name: string, sections: (string | null)[]): string {
  const seen = new Set([name.toLowerCase()]);
  const result: string[] = [];
  for (const section of sections) {
    if (!section || seen.has(section.toLowerCase())) continue;
    seen.add(section.toLowerCase());
    result.push(section);
  }
  return result.join(", ");
}

/** Photon `extent`: [west, north, east, south]. Reordered so another order still works. */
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
 * Islamic place of worship: `building=mosque`, or `amenity=place_of_worship` whose `religion`
 * is muslim. Public Photon usually has no `religion` tag; without it, the name decides
 * (churches and temples are `place_of_worship` too).
 */
function islamicWorshipPlace(p: PhotonProperties, name: string): boolean {
  if (p.osm_key === "building" && p.osm_value === "mosque") return true;
  if (p.osm_key !== "amenity" || p.osm_value !== "place_of_worship") return false;
  const religion = text((p.extra as { religion?: unknown } | null | undefined)?.religion);
  return religion ? religion === "muslim" : islamicWorshipPlaceName(name);
}
