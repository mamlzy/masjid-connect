import { describe, expect, it } from "vitest";

import {
  aksiPilih,
  barisKeduaTempat,
  gabungHasil,
  kueriCari,
  type HasilCariLokasi,
  type HasilTempatCari,
} from "../src/lib/cari-lokasi.ts";
import { bacaHasilAlamat, type HasilAlamat } from "../src/lib/photon.ts";
import bangunanMasjid from "./fixtures/photon/bangunan-masjid.json";
import gereja from "./fixtures/photon/gereja.json";
import indomaret from "./fixtures/photon/indomaret.json";
import jalanMargonda from "./fixtures/photon/jalan-margonda.json";
import kelurahanCimanggis from "./fixtures/photon/kelurahan-cimanggis.json";
import mushola from "./fixtures/photon/mushola.json";

describe("barisKeduaTempat: baris kedua hasil Tempat", () => {
  it("memakai alamat bila ada", () => {
    expect(barisKeduaTempat({ jenis: "masjid", alamat: "Jl. Taman Wijaya Kusuma" }, 1234)).toBe(
      "Jl. Taman Wijaya Kusuma",
    );
  });

  it.each([
    ["masjid", null, 1234, "Masjid · 1,2 km"],
    ["musholla", "  ", 350, "Musholla · 350 m"],
    ["ruang_terbuka", null, 15_400, "Ruang Terbuka · 15 km"],
  ] as const)("tanpa alamat: Jenis · jarak (%s, %j, %i m)", (jenis, alamat, jarak, baris) => {
    expect(barisKeduaTempat({ jenis, alamat }, jarak)).toBe(baris);
  });
});

describe("kueriCari: teks dan tengah peta untuk kunci cache", () => {
  it("belum mencari sebelum 3 karakter (setelah trim)", () => {
    expect(kueriCari("  al ", { lat: -6.1702, lng: 106.8313 })).toBeNull();
  });

  it("teks di-trim dan tengah peta dibulatkan 2 desimal, supaya geser sedikit tidak memicu request", () => {
    expect(kueriCari("  istiqlal ", { lat: -6.17024, lng: 106.83139 })).toEqual({
      q: "istiqlal",
      tengah: { lat: -6.17, lng: 106.83 },
    });
    expect(kueriCari("istiqlal", { lat: -6.1749, lng: 106.8251 })).toEqual(
      kueriCari("istiqlal", { lat: -6.1702, lng: 106.8313 }),
    );
  });
});

const tempat = (n: number, osm: HasilTempatCari["osm"] = null): HasilTempatCari => ({
  id: `t${n}`,
  jenis: "masjid",
  nama: `Masjid ${n}`,
  alamat: null,
  lokasi: { lat: -6.2, lng: 106.8 + n / 1000 },
  status: "terverifikasi",
  jarakMeter: n * 100,
  osm,
});

const alamat = (n: number, sebagian: Partial<HasilAlamat> = {}): HasilAlamat => ({
  nama: `Jalan ${n}`,
  alamat: "Depok, Jawa Barat",
  titik: { lat: -6.4, lng: 106.8 + n / 1000 },
  batas: null,
  osm: { tipe: "way", id: 1000 + n },
  jenis: null,
  ...sebagian,
});

const ringkas = (daftar: HasilCariLokasi[]) =>
  daftar.map((h) => (h.jenis === "tempat" ? h.tempat.id : h.alamat.nama));

describe("gabungHasil: hasil Tempat dan alamat Photon jadi satu daftar", () => {
  it("Tempat dulu, lalu alamat", () => {
    expect(ringkas(gabungHasil([tempat(1), tempat(2)], [alamat(1), alamat(2)]))).toEqual([
      "t1",
      "t2",
      "Jalan 1",
      "Jalan 2",
    ]);
  });

  it("maksimal 3 Tempat dan 5 alamat", () => {
    const daftar = gabungHasil(
      [1, 2, 3, 4].map((n) => tempat(n)),
      [1, 2, 3, 4, 5, 6, 7, 8].map((n) => alamat(n)),
    );
    expect(ringkas(daftar)).toEqual([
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
    const daftar = gabungHasil(
      [tempat(1, { tipe: "relation", id: 9_627_236 }), tempat(2, { tipe: "node", id: 1003 })],
      [
        alamat(1, { nama: "Masjid Istiqlal", osm: { tipe: "relation", id: 9_627_236 } }),
        alamat(2, { osm: { tipe: "way", id: 9_627_236 } }), // id sama, tipe beda: bukan duplikat
        alamat(3), // way 1003: tipe beda dengan node 1003
        alamat(4, { osm: { tipe: "node", id: 1003 } }),
        alamat(5, { osm: null }),
        alamat(6),
        alamat(7),
        alamat(8),
      ],
    );
    expect(ringkas(daftar)).toEqual([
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
    expect(ringkas(gabungHasil([], [alamat(1)]))).toEqual(["Jalan 1"]);
  });
});

describe("aksiPilih: apa yang dilakukan peta saat hasil dipilih", () => {
  it("Tempat: terbang ke Tempat itu (zoom 18) dan memilihnya, tanpa mengisi formulir", () => {
    expect(aksiPilih({ jenis: "tempat", tempat: tempat(1) })).toEqual({
      fokus: { lat: -6.2, lng: 106.801, zoom: 18 },
      tempat: { id: "t1", nama: "Masjid 1" },
      saran: null,
    });
  });

  it("alamat dengan extent: sesuaikan peta ke batasnya, zoom paling dekat 18", () => {
    const batas = { barat: 106.71, selatan: -6.46, timur: 106.91, utara: -6.31 };
    expect(aksiPilih({ jenis: "alamat", alamat: alamat(1, { batas }) })).toEqual({
      fokus: { batas, zoomMaks: 18 },
      tempat: null,
      saran: null,
    });
  });

  it("alamat tanpa extent: terbang ke titiknya dengan zoom 18", () => {
    expect(aksiPilih({ jenis: "alamat", alamat: alamat(1) })).toEqual({
      fokus: { lat: -6.4, lng: 106.801, zoom: 18 },
      tempat: null,
      saran: null,
    });
  });

  it("masjid OSM yang belum menjadi Tempat: membawa saran Nama + Jenis dari hasil itu", () => {
    const masjid = bacaHasilAlamat(bangunanMasjid)[6]!;
    expect(aksiPilih({ jenis: "alamat", alamat: masjid })).toMatchObject({
      tempat: null,
      saran: { nama: "Masjid Baiturrahim", jenis: "masjid" },
    });
  });

  it("musholla OSM: saran Jenis Musholla", () => {
    const musholla = bacaHasilAlamat(mushola)[0]!;
    expect(aksiPilih({ jenis: "alamat", alamat: musholla }).saran).toEqual({
      nama: "Mushola",
      jenis: "musholla",
    });
  });

  it.each([
    ["jalan", jalanMargonda],
    ["minimarket", indomaret],
    ["kelurahan", kelurahanCimanggis],
    ["gereja", gereja],
  ])("bukan tempat ibadah Islam (%s): tanpa saran", (_, fixture) => {
    const daftar = bacaHasilAlamat(fixture);
    expect(daftar.length).toBeGreaterThan(0);
    for (const hasil of daftar) {
      expect(aksiPilih({ jenis: "alamat", alamat: hasil }).saran).toBeNull();
    }
  });
});
