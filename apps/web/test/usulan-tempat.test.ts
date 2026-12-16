import { describe, expect, it } from "vitest";

import { ISIAN_TEMPAT_AWAL, isiDariSaran } from "../src/lib/usulan-tempat.ts";

const saran = { nama: "Masjid Baiturrahim", jenis: "mosque" } as const;

describe("isiDariSaran: saran Nama + Jenis dari hasil pencarian di formulir Usulkan Tempat", () => {
  it("Nama dan Jenis masih kosong: keduanya terisi dari saran", () => {
    expect(isiDariSaran(ISIAN_TEMPAT_AWAL, saran)).toEqual({
      jenis: "mosque",
      nama: "Masjid Baiturrahim",
      patokan: "",
    });
  });

  it("Nama yang sudah diketik tidak ditimpa, dan Jenis kosong pun tidak diisi", () => {
    const isian = { jenis: null, nama: "Masjid Al-Ikhlas RW 05", patokan: "dekat pasar" };
    expect(isiDariSaran(isian, saran)).toEqual(isian);
  });

  it("Nama kosong tapi Jenis sudah dipilih: Nama terisi, Jenis pilihan Pengguna tetap", () => {
    const isian = { jenis: "building", nama: "  ", patokan: "" } as const;
    expect(isiDariSaran(isian, saran)).toEqual({
      jenis: "building",
      nama: "Masjid Baiturrahim",
      patokan: "",
    });
  });

  it("tanpa saran (jalan, minimarket, area): isian tidak berubah", () => {
    expect(isiDariSaran(ISIAN_TEMPAT_AWAL, null)).toEqual(ISIAN_TEMPAT_AWAL);
  });

  describe("memilih masjid lain setelah Nama terisi dari saran", () => {
    const saranLain = { nama: "Musholla Al-Furqon", jenis: "musalla" } as const;
    const dariSaran = isiDariSaran(ISIAN_TEMPAT_AWAL, saran);

    it("Nama dan Jenis dari saran sebelumnya diganti dengan saran baru", () => {
      expect(isiDariSaran({ ...dariSaran, patokan: "dekat pasar" }, saranLain, saran)).toEqual({
        jenis: "musalla",
        nama: "Musholla Al-Furqon",
        patokan: "dekat pasar",
      });
    });

    it("Nama yang sudah diubah Pengguna setelah terisi tidak ditimpa", () => {
      const isian = { ...dariSaran, nama: "Masjid Baiturrahim Beji" };
      expect(isiDariSaran(isian, saranLain, saran)).toEqual(isian);
    });

    it("Jenis yang dipilih Pengguna tetap, Nama dari saran tetap diganti", () => {
      const isian = { ...dariSaran, jenis: "building" } as const;
      expect(isiDariSaran(isian, saranLain, saran)).toEqual({
        jenis: "building",
        nama: "Musholla Al-Furqon",
        patokan: "",
      });
    });

    it("memilih hasil tanpa saran (jalan, area) tidak mengosongkan Nama", () => {
      expect(isiDariSaran(dariSaran, null, saran)).toEqual(dariSaran);
    });
  });
});
