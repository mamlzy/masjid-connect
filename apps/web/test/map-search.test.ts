import { describe, expect, it } from "vitest";

import {
  selectAction,
  placeSecondLine,
  mergeResults,
  searchQuery,
  type MapSearchResult,
  type PlaceSearchResult,
} from "../src/lib/map-search.ts";
import { readAddressResult, type AddressResult } from "../src/lib/photon.ts";
import church from "./fixtures/photon/church.json";
import cimanggisVillage from "./fixtures/photon/cimanggis-village.json";
import indomaret from "./fixtures/photon/indomaret.json";
import margondaStreet from "./fixtures/photon/margonda-street.json";
import mosqueBuilding from "./fixtures/photon/mosque-building.json";
import musallaFixture from "./fixtures/photon/musalla.json";

describe("placeSecondLine: second line of a Place result", () => {
  it("uses the address when there is one", () => {
    expect(placeSecondLine({ kind: "mosque", address: "Jl. Taman Wijaya Kusuma" }, 1234)).toBe(
      "Jl. Taman Wijaya Kusuma",
    );
  });

  it.each([
    ["mosque", null, 1234, "Masjid · 1,2 km"],
    ["musalla", "  ", 350, "Musholla · 350 m"],
    ["open_space", null, 15_400, "Ruang Terbuka · 15 km"],
  ] as const)(
    "without an address: kind · distance (%s, %j, %i m)",
    (kind, addressText, distance, line) => {
      expect(placeSecondLine({ kind, address: addressText }, distance)).toBe(line);
    },
  );
});

describe("searchQuery: text and map center for the cache key", () => {
  it("doesn't search before 3 characters (after trim)", () => {
    expect(searchQuery("  al ", { lat: -6.1702, lng: 106.8313 })).toBeNull();
  });

  it("trims the text and rounds the map center to 2 decimals, so a small pan doesn't trigger a request", () => {
    expect(searchQuery("  istiqlal ", { lat: -6.17024, lng: 106.83139 })).toEqual({
      q: "istiqlal",
      center: { lat: -6.17, lng: 106.83 },
    });
    expect(searchQuery("istiqlal", { lat: -6.1749, lng: 106.8251 })).toEqual(
      searchQuery("istiqlal", { lat: -6.1702, lng: 106.8313 }),
    );
  });
});

const place = (n: number, osm: PlaceSearchResult["osm"] = null): PlaceSearchResult => ({
  id: `t${n}`,
  kind: "mosque",
  name: `Masjid ${n}`,
  address: null,
  location: { lat: -6.2, lng: 106.8 + n / 1000 },
  status: "verified",
  distanceMeters: n * 100,
  osm,
});

const streetAddress = (n: number, partial: Partial<AddressResult> = {}): AddressResult => ({
  name: `Jalan ${n}`,
  address: "Depok, Jawa Barat",
  point: { lat: -6.4, lng: 106.8 + n / 1000 },
  bounds: null,
  osm: { type: "way", id: 1000 + n },
  kind: null,
  ...partial,
});

const compact = (list: MapSearchResult[]) =>
  list.map((result) => (result.kind === "place" ? result.place.id : result.address.name));

describe("mergeResults: Place results and Photon addresses in one list", () => {
  it("Places first, then addresses", () => {
    expect(
      compact(mergeResults([place(1), place(2)], [streetAddress(1), streetAddress(2)])),
    ).toEqual(["t1", "t2", "Jalan 1", "Jalan 2"]);
  });

  it("at most 3 Places and 5 addresses", () => {
    const list = mergeResults(
      [1, 2, 3, 4].map((n) => place(n)),
      [1, 2, 3, 4, 5, 6, 7, 8].map((n) => streetAddress(n)),
    );
    expect(compact(list)).toEqual([
      "t1",
      "t2",
      "t3",
      "Jalan 1",
      "Jalan 2",
      "Jalan 3",
      "Jalan 4",
      "Jalan 5",
    ]);
  });

  it("drops addresses whose OSM object is already one of the Places, before the limit of 5", () => {
    const list = mergeResults(
      [place(1, { type: "relation", id: 9_627_236 }), place(2, { type: "node", id: 1003 })],
      [
        streetAddress(1, { name: "Masjid Istiqlal", osm: { type: "relation", id: 9_627_236 } }),
        streetAddress(2, { osm: { type: "way", id: 9_627_236 } }), // same id, other type: not a duplicate
        streetAddress(3), // way 1003: a different type from node 1003
        streetAddress(4, { osm: { type: "node", id: 1003 } }),
        streetAddress(5, { osm: null }),
        streetAddress(6),
        streetAddress(7),
        streetAddress(8),
      ],
    );
    expect(compact(list)).toEqual([
      "t1",
      "t2",
      "Jalan 2",
      "Jalan 3",
      "Jalan 5",
      "Jalan 6",
      "Jalan 7",
    ]);
  });

  it("only addresses when no Place matches", () => {
    expect(compact(mergeResults([], [streetAddress(1)]))).toEqual(["Jalan 1"]);
  });
});

describe("selectAction: what the map does when a result is picked", () => {
  it("Place: flies to that Place (zoom 18) and selects it, without filling the form", () => {
    expect(selectAction({ kind: "place", place: place(1) })).toEqual({
      focus: { lat: -6.2, lng: 106.801, zoom: 18 },
      place: { id: "t1", name: "Masjid 1" },
      suggestion: null,
    });
  });

  it("address with an extent: fits the map to its bounds, closest zoom 18", () => {
    const bounds = { west: 106.71, south: -6.46, east: 106.91, north: -6.31 };
    expect(selectAction({ kind: "address", address: streetAddress(1, { bounds }) })).toEqual({
      focus: { bounds, maxZoom: 18 },
      place: null,
      suggestion: null,
    });
  });

  it("address without an extent: flies to its point at zoom 18", () => {
    expect(selectAction({ kind: "address", address: streetAddress(1) })).toEqual({
      focus: { lat: -6.4, lng: 106.801, zoom: 18 },
      place: null,
      suggestion: null,
    });
  });

  it("OSM mosque that is not a Place yet: carries a suggested name + kind from that result", () => {
    const mosque = readAddressResult(mosqueBuilding)[6]!;
    expect(selectAction({ kind: "address", address: mosque })).toMatchObject({
      place: null,
      suggestion: { name: "Masjid Baiturrahim", kind: "mosque" },
    });
  });

  it("OSM musalla: suggests the musalla kind", () => {
    const musalla = readAddressResult(musallaFixture)[0]!;
    expect(selectAction({ kind: "address", address: musalla }).suggestion).toEqual({
      name: "Mushola",
      kind: "musalla",
    });
  });

  it.each([
    ["street", margondaStreet],
    ["minimarket", indomaret],
    ["village", cimanggisVillage],
    ["church", church],
  ])("not an Islamic place of worship (%s): no suggestion", (_, fixture) => {
    const list = readAddressResult(fixture);
    expect(list.length).toBeGreaterThan(0);
    for (const result of list) {
      expect(selectAction({ kind: "address", address: result }).suggestion).toBeNull();
    }
  });
});
