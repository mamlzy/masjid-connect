import { describe, expect, it } from "vitest";

import type { PlaceSearchResult } from "../src/lib/map-search.ts";
import { mapSelection } from "../src/lib/map-selection.ts";
import type { AddressResult } from "../src/lib/photon.ts";

// A community-Proposed Place far from the current view: not in the `map.places` layer yet.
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

describe("mapSelection: picking a search result on the Map page", () => {
  it("Place: flies there (zoom 18) and opens its summary from the search result, even if its pin isn't loaded yet", () => {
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

  it("address: only moves the map to its bounds and closes the summary, so the sheet goes back to the list in this area", () => {
    expect(mapSelection({ kind: "address", address: street })).toEqual({
      focus: { bounds: street.bounds, maxZoom: 18 },
      summary: null,
    });
  });

  it("address without an extent: flies to its point at zoom 18", () => {
    expect(mapSelection({ kind: "address", address: { ...street, bounds: null } })).toEqual({
      focus: { lat: -6.37, lng: 106.83, zoom: 18 },
      summary: null,
    });
  });
});
