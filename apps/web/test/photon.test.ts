import { describe, expect, it } from "vitest";

import { readAddressResult, addressSearchUrl } from "../src/lib/photon.ts";
import church from "./fixtures/photon/church.json";
import cimanggisVillage from "./fixtures/photon/cimanggis-village.json";
import depokCity from "./fixtures/photon/depok-city.json";
import indomaret from "./fixtures/photon/indomaret.json";
import istiqlalMosque from "./fixtures/photon/istiqlal-mosque.json";
import margondaStreet from "./fixtures/photon/margonda-street.json";
import mosqueBuilding from "./fixtures/photon/mosque-building.json";
import musalla from "./fixtures/photon/musalla.json";

const query = { q: "jalan margonda raya", center: { lat: -6.37, lng: 106.83 } };

describe("addressSearchUrl: Photon search URL from the text and map center", () => {
  it("has q, lat/lon bias to the map center, the Indonesia bbox, and limit 8", () => {
    const url = new URL(addressSearchUrl("https://photon.komoot.io", query)!);
    expect(url.origin + url.pathname).toBe("https://photon.komoot.io/api");
    expect(url.searchParams.get("q")).toBe("jalan margonda raya");
    expect(url.searchParams.get("lat")).toBe("-6.37");
    expect(url.searchParams.get("lon")).toBe("106.83");
    expect(url.searchParams.get("bbox")).toBe("94.5,-11.5,141.5,6.5");
    expect(url.searchParams.get("limit")).toBe("8");
  });

  it("asks for local OSM names, not translations by browser language", () => {
    const url = new URL(addressSearchUrl("https://photon.komoot.io", query)!);
    expect(url.searchParams.get("lang")).toBe("default");
  });

  it("a self-hosted base URL with a path and trailing slash still works", () => {
    const url = new URL(addressSearchUrl("https://geo.contoh.id/photon/", query)!);
    expect(url.origin + url.pathname).toBe("https://geo.contoh.id/photon/api");
  });

  it("an empty base URL means address search is off", () => {
    expect(addressSearchUrl("", query)).toBeNull();
    expect(addressSearchUrl("  ", query)).toBeNull();
  });
});

/** One place of worship with a `religion` tag (public Photon usually doesn't include it). */
const worshipPlace = (name: string, religion: string) => ({
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [106.8, -6.2] },
      properties: {
        name,
        osm_key: "amenity",
        osm_value: "place_of_worship",
        extra: { religion },
      },
    },
  ],
});

describe("readAddressResult: Photon GeoJSON response to address results", () => {
  it("OSM mosque: name, address line, point, area bounds, OSM reference, and a mosque guess", () => {
    expect(readAddressResult(istiqlalMosque)[0]).toEqual({
      name: "Masjid Istiqlal",
      address: "Jalan Kyai Haji Hasyim Asyari, Sawah Besar, DKI Jakarta, Jawa",
      point: { lat: -6.1702395, lng: 106.8310056 },
      bounds: { west: 106.8302594, south: -6.1715003, east: 106.8321378, north: -6.169029 },
      osm: { type: "relation", id: 9_627_236 },
      kind: "mosque",
    });
  });

  it("street: area bounds (extent) passed through, no kind guess", () => {
    expect(readAddressResult(margondaStreet)[0]).toEqual({
      name: "Jalan Raya Margonda",
      address: "Pondok Cina, Depok, Jawa Barat",
      point: { lat: -6.370_636_3, lng: 106.833_530_3 },
      bounds: { west: 106.832_708_6, south: -6.373_445_4, east: 106.834_200_9, north: -6.3678 },
      osm: { type: "way", id: 1_088_071_228 },
      kind: null,
    });
  });

  it("village and city: area relations with bounds, the address only the regions above", () => {
    expect(readAddressResult(cimanggisVillage)[0]).toMatchObject({
      name: "Cimanggis",
      address: "Bojong Gede, Kab Bogor, Jawa Barat",
      osm: { type: "relation", id: 19_957_936 },
      bounds: {
        west: 106.760_939_9,
        south: -6.515_436_6,
        east: 106.787_028_5,
        north: -6.491_711_5,
      },
      kind: null,
    });
    expect(readAddressResult(depokCity)[0]).toMatchObject({
      name: "Depok",
      address: "Jawa Barat",
      osm: { type: "relation", id: 14_525_364 },
      kind: null,
    });
  });

  it("non-mosque POI (minimarket): a point without bounds and no kind guess", () => {
    expect(readAddressResult(indomaret)[0]).toEqual({
      name: "Indomaret",
      address: "Jalan Raya Margonda, Pondok Cina, Depok, Jawa Barat",
      point: { lat: -6.358_085_9, lng: 106.832_784_5 },
      bounds: null,
      osm: { type: "node", id: 4_399_084_448 },
      kind: null,
    });
  });

  it("a mosque building without a religion tag (building=mosque) is still guessed as a mosque", () => {
    const result = readAddressResult(mosqueBuilding);
    expect(result.map((found) => found.kind)).toEqual(Array(8).fill("mosque"));
    expect(result[6]).toMatchObject({
      name: "Masjid Baiturrahim",
      address: "Jalan Garuda, Beji Timur, Depok, Jawa Barat",
      osm: { type: "way", id: 1_087_146_534 },
    });
  });

  it("mosque vs musalla is guessed from the name, same as the OSM import", () => {
    expect(readAddressResult(musalla)[0]).toMatchObject({
      name: "Mushola",
      address: "Jalan H, Tebet, Jakarta, Jawa",
      kind: "musalla",
    });
  });

  it("other places of worship and non-worship objects named masjid are not guessed", () => {
    expect(readAddressResult(church).map((result) => result.kind)).toEqual(Array(8).fill(null));
    const istiqlal = readAddressResult(istiqlalMosque);
    expect(istiqlal[4]).toMatchObject({ name: "MASJID ISTIQLAL", kind: null }); // building=yes
    expect(istiqlal[7]).toMatchObject({ name: "Perpustakaan Masjid Istiqlal", kind: null });
  });

  it("the religion tag decides when present", () => {
    expect(readAddressResult(worshipPlace("Langgar Al-Ikhlas", "muslim"))[0]?.kind).toBe("musalla");
    expect(readAddressResult(worshipPlace("Al-Hidayah", "muslim"))[0]?.kind).toBe("mosque");
    expect(readAddressResult(worshipPlace("Masjid Tua", "christian"))[0]?.kind).toBeNull();
  });

  it("address line: street + number first, without parts that repeat or equal the name", () => {
    const [result] = readAddressResult({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [106.83, -6.37] },
          properties: {
            name: "Pondok Cina",
            osm_type: "N",
            osm_id: 1,
            housenumber: "12",
            street: "Jalan Margonda",
            locality: "RT 03",
            district: "pondok cina",
            city: "Depok",
            county: "Depok",
            state: "Jawa Barat",
            country: "Indonesia",
            postcode: "16424",
          },
        },
      ],
    });
    expect(result?.address).toBe("Jalan Margonda No. 12, Depok, Jawa Barat");
  });

  it("an unreadable response becomes an empty list, broken features are dropped", () => {
    expect(readAddressResult(null)).toEqual([]);
    expect(readAddressResult({ message: "rate limited" })).toEqual([]);
    expect(
      readAddressResult({
        features: [{ geometry: null, properties: { name: "X" } }, ...indomaret.features],
      }).map((result) => result.osm?.id),
    ).toEqual([4_399_084_448, 1_840_967_975]);
  });
});
