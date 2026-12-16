import { describe, expect, it } from "vitest";

import type { PlaceSearchResult } from "../src/lib/map-search.ts";
import { mapSelection } from "../src/lib/map-selection.ts";
import type { AddressResult } from "../src/lib/photon.ts";

// Tempat Usulan jamaah yang jauh dari pandangan sekarang: belum ada di layer `peta.tempat`.
const farProposal: PlaceSearchResult = {
  id: "t-depok",
  kind: "musalla",
  name: "Musholla Al Ikhlas",
  address: "Jl. Raya Bogor No. 12, Cimanggis, Depok",
  location: { lat: -6.3712, lng: 106.8601 },
  status: "proposed",
  distanceMeters: 22_400,
  osm: null,
};

const street: AddressResult = {
  name: "Jalan Margonda Raya",
  address: "Depok, Jawa Barat",
  point: { lat: -6.37, lng: 106.83 },
  bounds: { west: 106.82, south: -6.4, east: 106.84, north: -6.35 },
  osm: { type: "way", id: 23_456 },
  kind: null,
};

describe("pilihanPeta: memilih hasil pencarian di halaman Peta", () => {
  it("Tempat: terbang ke sana (zoom 18) dan membuka ringkasannya dari hasil pencarian, walau pin-nya belum dimuat", () => {
    expect(mapSelection({ kind: "place", place: farProposal })).toEqual({
      focus: { lat: -6.3712, lng: 106.8601, zoom: 18 },
      summary: {
        id: "t-depok",
        kind: "musalla",
        name: "Musholla Al Ikhlas",
        address: "Jl. Raya Bogor No. 12, Cimanggis, Depok",
        location: { lat: -6.3712, lng: 106.8601 },
        status: "proposed",
      },
    });
  });

  it("alamat: hanya menggerakkan peta ke batasnya dan menutup ringkasan, supaya sheet kembali ke daftar di area ini", () => {
    expect(mapSelection({ kind: "address", address: street })).toEqual({
      focus: { bounds: street.bounds, maxZoom: 18 },
      summary: null,
    });
  });

  it("alamat tanpa extent: terbang ke titiknya dengan zoom 18", () => {
    expect(mapSelection({ kind: "address", address: { ...street, bounds: null } })).toEqual({
      focus: { lat: -6.37, lng: 106.83, zoom: 18 },
      summary: null,
    });
  });
});
