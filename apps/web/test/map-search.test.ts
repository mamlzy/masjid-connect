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

describe("barisKeduaTempat: baris kedua hasil Tempat", () => {
  it("memakai alamat bila ada", () => {
    expect(placeSecondLine({ kind: "mosque", address: "Jl. Taman Wijaya Kusuma" }, 1234)).toBe(
      "Jl. Taman Wijaya Kusuma",
    );
  });

  it.each([
    ["mosque", null, 1234, "Masjid · 1,2 km"],
    ["musalla", "  ", 350, "Musholla · 350 m"],
    ["open_space", null, 15_400, "Ruang Terbuka · 15 km"],
  ] as const)("tanpa alamat: Jenis · jarak (%s, %j, %i m)", (kind, addressText, distance, line) => {
    expect(placeSecondLine({ kind, address: addressText }, distance)).toBe(line);
  });
});

describe("kueriCari: teks dan tengah peta untuk kunci cache", () => {
  it("belum mencari sebelum 3 karakter (setelah trim)", () => {
    expect(searchQuery("  al ", { lat: -6.1702, lng: 106.8313 })).toBeNull();
  });

  it("teks di-trim dan tengah peta dibulatkan 2 desimal, supaya geser sedikit tidak memicu request", () => {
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
  list.map((h) => (h.kind === "place" ? h.place.id : h.address.name));

describe("gabungHasil: hasil Tempat dan alamat Photon jadi satu daftar", () => {
  it("Tempat dulu, lalu alamat", () => {
    expect(
      compact(mergeResults([place(1), place(2)], [streetAddress(1), streetAddress(2)])),
    ).toEqual(["t1", "t2", "Jalan 1", "Jalan 2"]);
  });

  it("maksimal 3 Tempat dan 5 alamat", () => {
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

  it("alamat yang objek OSM-nya sudah menjadi salah satu Tempat dibuang, sebelum dibatasi 5", () => {
    const list = mergeResults(
      [place(1, { type: "relation", id: 9_627_236 }), place(2, { type: "node", id: 1003 })],
      [
        streetAddress(1, { name: "Masjid Istiqlal", osm: { type: "relation", id: 9_627_236 } }),
        streetAddress(2, { osm: { type: "way", id: 9_627_236 } }), // id sama, tipe beda: bukan duplikat
        streetAddress(3), // way 1003: tipe beda dengan node 1003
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

  it("alamat saja bila tidak ada Tempat yang cocok", () => {
    expect(compact(mergeResults([], [streetAddress(1)]))).toEqual(["Jalan 1"]);
  });
});

describe("aksiPilih: apa yang dilakukan peta saat hasil dipilih", () => {
  it("Tempat: terbang ke Tempat itu (zoom 18) dan memilihnya, tanpa mengisi formulir", () => {
    expect(selectAction({ kind: "place", place: place(1) })).toEqual({
      focus: { lat: -6.2, lng: 106.801, zoom: 18 },
      place: { id: "t1", name: "Masjid 1" },
      suggestion: null,
    });
  });

  it("alamat dengan extent: sesuaikan peta ke batasnya, zoom paling dekat 18", () => {
    const bounds = { west: 106.71, south: -6.46, east: 106.91, north: -6.31 };
    expect(selectAction({ kind: "address", address: streetAddress(1, { bounds }) })).toEqual({
      focus: { bounds, maxZoom: 18 },
      place: null,
      suggestion: null,
    });
  });

  it("alamat tanpa extent: terbang ke titiknya dengan zoom 18", () => {
    expect(selectAction({ kind: "address", address: streetAddress(1) })).toEqual({
      focus: { lat: -6.4, lng: 106.801, zoom: 18 },
      place: null,
      suggestion: null,
    });
  });

  it("masjid OSM yang belum menjadi Tempat: membawa saran Nama + Jenis dari hasil itu", () => {
    const mosque = readAddressResult(mosqueBuilding)[6]!;
    expect(selectAction({ kind: "address", address: mosque })).toMatchObject({
      place: null,
      suggestion: { name: "Masjid Baiturrahim", kind: "mosque" },
    });
  });

  it("musholla OSM: saran Jenis Musholla", () => {
    const musalla = readAddressResult(musallaFixture)[0]!;
    expect(selectAction({ kind: "address", address: musalla }).suggestion).toEqual({
      name: "Mushola",
      kind: "musalla",
    });
  });

  it.each([
    ["jalan", margondaStreet],
    ["minimarket", indomaret],
    ["kelurahan", cimanggisVillage],
    ["gereja", church],
  ])("bukan tempat ibadah Islam (%s): tanpa saran", (_, fixture) => {
    const list = readAddressResult(fixture);
    expect(list.length).toBeGreaterThan(0);
    for (const result of list) {
      expect(selectAction({ kind: "address", address: result }).suggestion).toBeNull();
    }
  });
});
