import { describe, expect, it } from "vitest";

import { readAddressResult, addressSearchUrl } from "../src/lib/photon.ts";
import bangunanMasjid from "./fixtures/photon/bangunan-masjid.json";
import gereja from "./fixtures/photon/gereja.json";
import indomaret from "./fixtures/photon/indomaret.json";
import jalanMargonda from "./fixtures/photon/jalan-margonda.json";
import kelurahanCimanggis from "./fixtures/photon/kelurahan-cimanggis.json";
import kotaDepok from "./fixtures/photon/kota-depok.json";
import masjidIstiqlal from "./fixtures/photon/masjid-istiqlal.json";
import mushola from "./fixtures/photon/mushola.json";

const query = { q: "jalan margonda raya", center: { lat: -6.37, lng: 106.83 } };

describe("urlCariAlamat: URL pencarian Photon dari teks dan tengah peta", () => {
  it("berisi q, prioritas lat/lon ke tengah peta, bbox Indonesia, dan limit 8", () => {
    const url = new URL(addressSearchUrl("https://photon.komoot.io", query)!);
    expect(url.origin + url.pathname).toBe("https://photon.komoot.io/api");
    expect(url.searchParams.get("q")).toBe("jalan margonda raya");
    expect(url.searchParams.get("lat")).toBe("-6.37");
    expect(url.searchParams.get("lon")).toBe("106.83");
    expect(url.searchParams.get("bbox")).toBe("94.5,-11.5,141.5,6.5");
    expect(url.searchParams.get("limit")).toBe("8");
  });

  it("meminta nama lokal OSM, bukan terjemahan menurut bahasa browser", () => {
    const url = new URL(addressSearchUrl("https://photon.komoot.io", query)!);
    expect(url.searchParams.get("lang")).toBe("default");
  });

  it("base URL self-host dengan path dan garis miring di akhir tetap benar", () => {
    const url = new URL(addressSearchUrl("https://geo.contoh.id/photon/", query)!);
    expect(url.origin + url.pathname).toBe("https://geo.contoh.id/photon/api");
  });

  it("base URL kosong berarti pencarian alamat mati", () => {
    expect(addressSearchUrl("", query)).toBeNull();
    expect(addressSearchUrl("  ", query)).toBeNull();
  });
});

/** Satu tempat ibadah dengan tag `religion` (Photon publik biasanya tidak membawanya). */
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

describe("bacaHasilAlamat: respons GeoJSON Photon menjadi hasil alamat", () => {
  it("masjid OSM: nama, baris alamat, titik, batas area, referensi OSM, dan tebakan Masjid", () => {
    expect(readAddressResult(masjidIstiqlal)[0]).toEqual({
      name: "Masjid Istiqlal",
      address: "Jalan Kyai Haji Hasyim Asyari, Sawah Besar, DKI Jakarta, Jawa",
      point: { lat: -6.1702395, lng: 106.8310056 },
      bounds: { west: 106.8302594, south: -6.1715003, east: 106.8321378, north: -6.169029 },
      osm: { type: "relation", id: 9_627_236 },
      kind: "mosque",
    });
  });

  it("jalan: batas area (extent) diteruskan, tanpa tebakan Jenis", () => {
    expect(readAddressResult(jalanMargonda)[0]).toEqual({
      name: "Jalan Raya Margonda",
      address: "Pondok Cina, Depok, Jawa Barat",
      point: { lat: -6.370_636_3, lng: 106.833_530_3 },
      bounds: { west: 106.832_708_6, south: -6.373_445_4, east: 106.834_200_9, north: -6.3678 },
      osm: { type: "way", id: 1_088_071_228 },
      kind: null,
    });
  });

  it("kelurahan dan kota: area relation dengan batas, alamat hanya wilayah di atasnya", () => {
    expect(readAddressResult(kelurahanCimanggis)[0]).toMatchObject({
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
    expect(readAddressResult(kotaDepok)[0]).toMatchObject({
      name: "Depok",
      address: "Jawa Barat",
      osm: { type: "relation", id: 14_525_364 },
      kind: null,
    });
  });

  it("POI non-masjid (minimarket): titik tanpa batas dan tanpa tebakan Jenis", () => {
    expect(readAddressResult(indomaret)[0]).toEqual({
      name: "Indomaret",
      address: "Jalan Raya Margonda, Pondok Cina, Depok, Jawa Barat",
      point: { lat: -6.358_085_9, lng: 106.832_784_5 },
      bounds: null,
      osm: { type: "node", id: 4_399_084_448 },
      kind: null,
    });
  });

  it("bangunan masjid tanpa tag religion (building=mosque) tetap ditebak Masjid", () => {
    const result = readAddressResult(bangunanMasjid);
    expect(result.map((h) => h.kind)).toEqual(Array(8).fill("mosque"));
    expect(result[6]).toMatchObject({
      name: "Masjid Baiturrahim",
      address: "Jalan Garuda, Beji Timur, Depok, Jawa Barat",
      osm: { type: "way", id: 1_087_146_534 },
    });
  });

  it("Masjid vs Musholla ditebak dari nama, sama dengan impor OSM", () => {
    expect(readAddressResult(mushola)[0]).toMatchObject({
      name: "Mushola",
      address: "Jalan H, Tebet, Jakarta, Jawa",
      kind: "musalla",
    });
  });

  it("tempat ibadah lain dan objek non-ibadah bernama masjid tidak ditebak", () => {
    expect(readAddressResult(gereja).map((h) => h.kind)).toEqual(Array(8).fill(null));
    const istiqlal = readAddressResult(masjidIstiqlal);
    expect(istiqlal[4]).toMatchObject({ name: "MASJID ISTIQLAL", kind: null }); // building=yes
    expect(istiqlal[7]).toMatchObject({ name: "Perpustakaan Masjid Istiqlal", kind: null });
  });

  it("tag religion menentukan bila ada", () => {
    expect(readAddressResult(worshipPlace("Langgar Al-Ikhlas", "muslim"))[0]?.kind).toBe("musalla");
    expect(readAddressResult(worshipPlace("Al-Hidayah", "muslim"))[0]?.kind).toBe("mosque");
    expect(readAddressResult(worshipPlace("Masjid Tua", "christian"))[0]?.kind).toBeNull();
  });

  it("baris alamat: jalan + nomor dulu, tanpa bagian yang berulang atau sama dengan nama", () => {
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

  it("respons yang tidak terbaca menjadi daftar kosong, fitur rusak dibuang", () => {
    expect(readAddressResult(null)).toEqual([]);
    expect(readAddressResult({ message: "rate limited" })).toEqual([]);
    expect(
      readAddressResult({
        features: [{ geometry: null, properties: { name: "X" } }, ...indomaret.features],
      }).map((h) => h.osm?.id),
    ).toEqual([4_399_084_448, 1_840_967_975]);
  });
});
