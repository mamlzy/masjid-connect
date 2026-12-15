import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

/** Aula di Jakarta Pusat; titik-titik lain di file ini diukur dari sini. */
const AULA = { lat: -6.1702, lng: 106.8313 };

/** Geser titik ke utara sekian meter (1° lintang ≈ 111,32 km). */
const utara = (titik: { lat: number; lng: number }, meter: number) => ({
  ...titik,
  lat: titik.lat + meter / 111_320,
});

/** Kotak peta di sekitar titik, cukup dekat untuk pin tanpa cluster. */
const sekitar = (titik: { lat: number; lng: number }) => ({
  batas: {
    barat: titik.lng - 0.01,
    selatan: titik.lat - 0.01,
    timur: titik.lng + 0.01,
    utara: titik.lat + 0.01,
  },
  zoom: 16,
});

describe("tempat.usulkan", () => {
  const t = useSeam1();

  it("Usulan Tempat tersimpan dengan koordinat, jenis, patokan, dan zona waktu, lalu tampil sebagai Usulan di peta", async () => {
    const hasil = await t.pengguna().tempat.usulkan({
      jenis: "gedung",
      nama: "Aula Serbaguna RW 05",
      patokan: "Belakang pos ronda, sebelah lapangan voli",
      lokasi: AULA,
    });

    expect(hasil.hasil).toBe("dibuat");
    const id = hasil.hasil === "dibuat" ? hasil.tempat.id : "";
    const detail = await t.anonim().tempat.detail({ id });
    expect(detail).toMatchObject({
      jenis: "gedung",
      nama: "Aula Serbaguna RW 05",
      alamat: "Belakang pos ronda, sebelah lapangan voli",
      lokasi: AULA,
      zonaWaktu: "WIB",
      status: "usulan",
    });

    const peta = await t.anonim().peta.tempat(sekitar(AULA));
    expect(peta.tempat.map((p) => [p.id, p.status])).toEqual([[id, "usulan"]]);
  });

  it("zona waktu diturunkan dari koordinat pin", async () => {
    const klien = t.pengguna();
    const zona = async (lokasi: { lat: number; lng: number }) => {
      const hasil = await klien.tempat.usulkan({
        jenis: "musholla",
        nama: "Musholla Baru",
        lokasi,
      });
      if (hasil.hasil !== "dibuat") throw new Error("duplikat");
      return (await t.anonim().tempat.detail({ id: hasil.tempat.id })).zonaWaktu;
    };

    expect(await zona({ lat: -5.1477, lng: 119.4327 })).toBe("WITA"); // Makassar
    expect(await zona({ lat: -2.5337, lng: 140.7181 })).toBe("WIT"); // Jayapura
    expect(await zona({ lat: -0.0263, lng: 109.3425 })).toBe("WIB"); // Pontianak
  });

  it("pin di luar Indonesia ditolak", async () => {
    await expect(
      t.pengguna().tempat.usulkan({
        jenis: "masjid",
        nama: "Masjid Sultan",
        lokasi: { lat: 1.3022, lng: 103.8591 }, // Singapura
      }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Titik ini di luar wilayah Indonesia",
    });
  });

  it("anonim harus masuk dulu", async () => {
    await expect(
      t.anonim().tempat.usulkan({ jenis: "gedung", nama: "Aula", lokasi: AULA }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  describe("cek duplikat (radius 50 m, nama mirip)", () => {
    const tanamDiAula = (nama: string) =>
      tanamTempat(t.db, { nama, lokasi: { x: AULA.lng, y: AULA.lat } });

    it("Tempat bernama mirip dalam 50 m ditawarkan, dan tidak ada yang disimpan", async () => {
      const ada = await tanamDiAula("Masjid Al-Ikhlas");

      const hasil = await t.pengguna().tempat.usulkan({
        jenis: "masjid",
        nama: "masjid al ikhlas",
        lokasi: utara(AULA, 30),
      });

      expect(hasil).toMatchObject({
        hasil: "duplikat",
        duplikat: [
          { id: ada.id, nama: "Masjid Al-Ikhlas", jenis: "masjid", status: "terverifikasi" },
        ],
      });
      if (hasil.hasil !== "duplikat") return;
      expect(hasil.duplikat[0]!.jarakMeter).toBeCloseTo(30, 0);
      const peta = await t.anonim().peta.tempat(sekitar(AULA));
      expect(peta.tempat.map((p) => p.id)).toEqual([ada.id]);
    });

    it("nama yang ditulis sedikit berbeda tetap dianggap mirip", async () => {
      const ada = await tanamDiAula("Musholla Nurul Huda");

      const cek = await t.pengguna().tempat.cekDuplikat({
        nama: "Mushola Nurul Hudaa",
        lokasi: utara(AULA, 10),
      });

      expect(cek.map((m) => m.id)).toEqual([ada.id]);
    });

    it("nama mirip tapi lebih dari 50 m bukan duplikat", async () => {
      await tanamDiAula("Masjid Al-Ikhlas");

      const cek = await t.pengguna().tempat.cekDuplikat({
        nama: "Masjid Al-Ikhlas",
        lokasi: utara(AULA, 80),
      });

      expect(cek).toEqual([]);
    });

    it("Tempat lain di dekatnya dengan nama berbeda bukan duplikat", async () => {
      await tanamDiAula("Masjid Al-Ikhlas");
      await tanamDiAula("Masjid Nurul Iman");

      const cek = await t.pengguna().tempat.cekDuplikat({
        nama: "Masjid Baitul Makmur",
        lokasi: utara(AULA, 5),
      });

      expect(cek).toEqual([]);
    });

    it("Tempat Ditolak tidak ditawarkan", async () => {
      await tanamTempat(t.db, {
        nama: "Aula Serbaguna",
        status: "ditolak",
        lokasi: { x: AULA.lng, y: AULA.lat },
      });

      const cek = await t.pengguna().tempat.cekDuplikat({ nama: "Aula Serbaguna", lokasi: AULA });

      expect(cek).toEqual([]);
    });

    it('"Bukan, ini Tempat lain" tetap menyimpan Usulan', async () => {
      const ada = await tanamDiAula("Gedung Dakwah");

      const hasil = await t.pengguna().tempat.usulkan({
        jenis: "gedung",
        nama: "Gedung Dakwah Lantai 2",
        lokasi: utara(AULA, 5),
        bukanDuplikat: true,
      });

      expect(hasil.hasil).toBe("dibuat");
      const peta = await t.anonim().peta.tempat(sekitar(AULA));
      expect(peta.tempat).toHaveLength(2);
      expect(peta.tempat.map((p) => p.id)).toContain(ada.id);
    });
  });
});
