import { describe, expect, it } from "vitest";

import { bacaHasilAlamat, urlCariAlamat } from "../src/lib/photon.ts";
import bangunanMasjid from "./fixtures/photon/bangunan-masjid.json";
import gereja from "./fixtures/photon/gereja.json";
import indomaret from "./fixtures/photon/indomaret.json";
import jalanMargonda from "./fixtures/photon/jalan-margonda.json";
import kelurahanCimanggis from "./fixtures/photon/kelurahan-cimanggis.json";
import kotaDepok from "./fixtures/photon/kota-depok.json";
import masjidIstiqlal from "./fixtures/photon/masjid-istiqlal.json";
import mushola from "./fixtures/photon/mushola.json";

const kueri = { q: "jalan margonda raya", tengah: { lat: -6.37, lng: 106.83 } };

describe("urlCariAlamat: URL pencarian Photon dari teks dan tengah peta", () => {
  it("berisi q, prioritas lat/lon ke tengah peta, bbox Indonesia, dan limit 8", () => {
    const url = new URL(urlCariAlamat("https://photon.komoot.io", kueri)!);
    expect(url.origin + url.pathname).toBe("https://photon.komoot.io/api");
    expect(url.searchParams.get("q")).toBe("jalan margonda raya");
    expect(url.searchParams.get("lat")).toBe("-6.37");
    expect(url.searchParams.get("lon")).toBe("106.83");
    expect(url.searchParams.get("bbox")).toBe("94.5,-11.5,141.5,6.5");
    expect(url.searchParams.get("limit")).toBe("8");
  });

  it("meminta nama lokal OSM, bukan terjemahan menurut bahasa browser", () => {
    const url = new URL(urlCariAlamat("https://photon.komoot.io", kueri)!);
    expect(url.searchParams.get("lang")).toBe("default");
  });

  it("base URL self-host dengan path dan garis miring di akhir tetap benar", () => {
    const url = new URL(urlCariAlamat("https://geo.contoh.id/photon/", kueri)!);
    expect(url.origin + url.pathname).toBe("https://geo.contoh.id/photon/api");
  });

  it("base URL kosong berarti pencarian alamat mati", () => {
    expect(urlCariAlamat("", kueri)).toBeNull();
    expect(urlCariAlamat("  ", kueri)).toBeNull();
  });
});

/** Satu tempat ibadah dengan tag `religion` (Photon publik biasanya tidak membawanya). */
const tempatIbadah = (name: string, religion: string) => ({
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
    expect(bacaHasilAlamat(masjidIstiqlal)[0]).toEqual({
      nama: "Masjid Istiqlal",
      alamat: "Jalan Kyai Haji Hasyim Asyari, Sawah Besar, DKI Jakarta, Jawa",
      titik: { lat: -6.1702395, lng: 106.8310056 },
      batas: { barat: 106.8302594, selatan: -6.1715003, timur: 106.8321378, utara: -6.169029 },
      osm: { tipe: "relation", id: 9_627_236 },
      jenis: "masjid",
    });
  });

  it("jalan: batas area (extent) diteruskan, tanpa tebakan Jenis", () => {
    expect(bacaHasilAlamat(jalanMargonda)[0]).toEqual({
      nama: "Jalan Raya Margonda",
      alamat: "Pondok Cina, Depok, Jawa Barat",
      titik: { lat: -6.370_636_3, lng: 106.833_530_3 },
      batas: { barat: 106.832_708_6, selatan: -6.373_445_4, timur: 106.834_200_9, utara: -6.3678 },
      osm: { tipe: "way", id: 1_088_071_228 },
      jenis: null,
    });
  });

  it("kelurahan dan kota: area relation dengan batas, alamat hanya wilayah di atasnya", () => {
    expect(bacaHasilAlamat(kelurahanCimanggis)[0]).toMatchObject({
      nama: "Cimanggis",
      alamat: "Bojong Gede, Kab Bogor, Jawa Barat",
      osm: { tipe: "relation", id: 19_957_936 },
      batas: {
        barat: 106.760_939_9,
        selatan: -6.515_436_6,
        timur: 106.787_028_5,
        utara: -6.491_711_5,
      },
      jenis: null,
    });
    expect(bacaHasilAlamat(kotaDepok)[0]).toMatchObject({
      nama: "Depok",
      alamat: "Jawa Barat",
      osm: { tipe: "relation", id: 14_525_364 },
      jenis: null,
    });
  });

  it("POI non-masjid (minimarket): titik tanpa batas dan tanpa tebakan Jenis", () => {
    expect(bacaHasilAlamat(indomaret)[0]).toEqual({
      nama: "Indomaret",
      alamat: "Jalan Raya Margonda, Pondok Cina, Depok, Jawa Barat",
      titik: { lat: -6.358_085_9, lng: 106.832_784_5 },
      batas: null,
      osm: { tipe: "node", id: 4_399_084_448 },
      jenis: null,
    });
  });

  it("bangunan masjid tanpa tag religion (building=mosque) tetap ditebak Masjid", () => {
    const hasil = bacaHasilAlamat(bangunanMasjid);
    expect(hasil.map((h) => h.jenis)).toEqual(Array(8).fill("masjid"));
    expect(hasil[6]).toMatchObject({
      nama: "Masjid Baiturrahim",
      alamat: "Jalan Garuda, Beji Timur, Depok, Jawa Barat",
      osm: { tipe: "way", id: 1_087_146_534 },
    });
  });

  it("Masjid vs Musholla ditebak dari nama, sama dengan impor OSM", () => {
    expect(bacaHasilAlamat(mushola)[0]).toMatchObject({
      nama: "Mushola",
      alamat: "Jalan H, Tebet, Jakarta, Jawa",
      jenis: "musholla",
    });
  });

  it("tempat ibadah lain dan objek non-ibadah bernama masjid tidak ditebak", () => {
    expect(bacaHasilAlamat(gereja).map((h) => h.jenis)).toEqual(Array(8).fill(null));
    const istiqlal = bacaHasilAlamat(masjidIstiqlal);
    expect(istiqlal[4]).toMatchObject({ nama: "MASJID ISTIQLAL", jenis: null }); // building=yes
    expect(istiqlal[7]).toMatchObject({ nama: "Perpustakaan Masjid Istiqlal", jenis: null });
  });

  it("tag religion menentukan bila ada", () => {
    expect(bacaHasilAlamat(tempatIbadah("Langgar Al-Ikhlas", "muslim"))[0]?.jenis).toBe("musholla");
    expect(bacaHasilAlamat(tempatIbadah("Al-Hidayah", "muslim"))[0]?.jenis).toBe("masjid");
    expect(bacaHasilAlamat(tempatIbadah("Masjid Tua", "christian"))[0]?.jenis).toBeNull();
  });

  it("baris alamat: jalan + nomor dulu, tanpa bagian yang berulang atau sama dengan nama", () => {
    const [hasil] = bacaHasilAlamat({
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
    expect(hasil?.alamat).toBe("Jalan Margonda No. 12, Depok, Jawa Barat");
  });

  it("respons yang tidak terbaca menjadi daftar kosong, fitur rusak dibuang", () => {
    expect(bacaHasilAlamat(null)).toEqual([]);
    expect(bacaHasilAlamat({ message: "rate limited" })).toEqual([]);
    expect(
      bacaHasilAlamat({
        features: [{ geometry: null, properties: { name: "X" } }, ...indomaret.features],
      }).map((h) => h.osm?.id),
    ).toEqual([4_399_084_448, 1_840_967_975]);
  });
});
