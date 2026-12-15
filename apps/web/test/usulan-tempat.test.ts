import { describe, expect, it } from "vitest";

import { ISIAN_TEMPAT_AWAL, isiDariSaran } from "../src/lib/usulan-tempat.ts";

const saran = { nama: "Masjid Baiturrahim", jenis: "masjid" } as const;

describe("isiDariSaran: saran Nama + Jenis dari hasil pencarian di formulir Usulkan Tempat", () => {
  it("Nama dan Jenis masih kosong: keduanya terisi dari saran", () => {
    expect(isiDariSaran(ISIAN_TEMPAT_AWAL, saran)).toEqual({
      jenis: "masjid",
      nama: "Masjid Baiturrahim",
      patokan: "",
    });
  });

  it("Nama yang sudah diketik tidak ditimpa, dan Jenis kosong pun tidak diisi", () => {
    const isian = { jenis: null, nama: "Masjid Al-Ikhlas RW 05", patokan: "dekat pasar" };
    expect(isiDariSaran(isian, saran)).toEqual(isian);
  });

  it("Nama kosong tapi Jenis sudah dipilih: Nama terisi, Jenis pilihan Pengguna tetap", () => {
    const isian = { jenis: "gedung", nama: "  ", patokan: "" } as const;
    expect(isiDariSaran(isian, saran)).toEqual({
      jenis: "gedung",
      nama: "Masjid Baiturrahim",
      patokan: "",
    });
  });

  it("tanpa saran (jalan, minimarket, area): isian tidak berubah", () => {
    expect(isiDariSaran(ISIAN_TEMPAT_AWAL, null)).toEqual(ISIAN_TEMPAT_AWAL);
  });
});
