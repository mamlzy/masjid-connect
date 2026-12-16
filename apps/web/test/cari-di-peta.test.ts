import { describe, expect, it } from "vitest";

import { pilihanPeta } from "../src/lib/cari-di-peta.ts";
import type { HasilTempatCari } from "../src/lib/cari-peta.ts";
import type { HasilAlamat } from "../src/lib/photon.ts";

// Tempat Usulan jamaah yang jauh dari pandangan sekarang: belum ada di layer `peta.tempat`.
const usulanJauh: HasilTempatCari = {
  id: "t-depok",
  jenis: "musalla",
  nama: "Musholla Al Ikhlas",
  alamat: "Jl. Raya Bogor No. 12, Cimanggis, Depok",
  lokasi: { lat: -6.3712, lng: 106.8601 },
  status: "proposed",
  jarakMeter: 22_400,
  osm: null,
};

const jalan: HasilAlamat = {
  nama: "Jalan Margonda Raya",
  alamat: "Depok, Jawa Barat",
  titik: { lat: -6.37, lng: 106.83 },
  batas: { barat: 106.82, selatan: -6.4, timur: 106.84, utara: -6.35 },
  osm: { tipe: "way", id: 23_456 },
  jenis: null,
};

describe("pilihanPeta: memilih hasil pencarian di halaman Peta", () => {
  it("Tempat: terbang ke sana (zoom 18) dan membuka ringkasannya dari hasil pencarian, walau pin-nya belum dimuat", () => {
    expect(pilihanPeta({ jenis: "tempat", tempat: usulanJauh })).toEqual({
      fokus: { lat: -6.3712, lng: 106.8601, zoom: 18 },
      ringkasan: {
        id: "t-depok",
        jenis: "musalla",
        nama: "Musholla Al Ikhlas",
        alamat: "Jl. Raya Bogor No. 12, Cimanggis, Depok",
        lokasi: { lat: -6.3712, lng: 106.8601 },
        status: "proposed",
      },
    });
  });

  it("alamat: hanya menggerakkan peta ke batasnya dan menutup ringkasan, supaya sheet kembali ke daftar di area ini", () => {
    expect(pilihanPeta({ jenis: "alamat", alamat: jalan })).toEqual({
      fokus: { batas: jalan.batas, zoomMaks: 18 },
      ringkasan: null,
    });
  });

  it("alamat tanpa extent: terbang ke titiknya dengan zoom 18", () => {
    expect(pilihanPeta({ jenis: "alamat", alamat: { ...jalan, batas: null } })).toEqual({
      fokus: { lat: -6.37, lng: 106.83, zoom: 18 },
      ringkasan: null,
    });
  });
});
