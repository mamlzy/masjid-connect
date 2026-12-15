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

  const tanamDiAula = (nama: string) =>
    tanamTempat(t.db, { nama, lokasi: { x: AULA.lng, y: AULA.lat } });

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

  /** Usulan Tempat baru milik `pengusul`, di titik `lokasi`. */
  async function usulanTempat(pengusul = t.pengguna(), lokasi = AULA, nama = "Aula Serbaguna") {
    const hasil = await pengusul.tempat.usulkan({ jenis: "gedung", nama, lokasi });
    if (hasil.hasil !== "dibuat") throw new Error("duplikat");
    return hasil.tempat.id;
  }

  describe("Konfirmasi", () => {
    it("Tempat Usulan menjadi Terverifikasi pada Konfirmasi benar ketiga", async () => {
      const id = await usulanTempat();
      const beri = () => t.pengguna().konfirmasi.beri({ jenis: "tempat", id, nilai: "benar" });

      await beri();
      expect(await beri()).toMatchObject({ status: "usulan", benar: 2 });
      expect(await beri()).toMatchObject({ status: "terverifikasi", benar: 3 });

      expect((await t.anonim().tempat.detail({ id })).status).toBe("terverifikasi");
      const peta = await t.anonim().peta.tempat(sekitar(AULA));
      expect(peta.tempat.map((p) => p.status)).toEqual(["terverifikasi"]);
    });

    it("Tempat Usulan Ditolak pada skor −3 dan hilang dari peta", async () => {
      const id = await usulanTempat();
      const beri = () =>
        t.pengguna().konfirmasi.beri({ jenis: "tempat", id, nilai: "tidak_sesuai" });

      await beri();
      await beri();
      expect(await beri()).toMatchObject({ status: "ditolak" });

      await expect(t.anonim().tempat.detail({ id })).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect((await t.anonim().peta.tempat(sekitar(AULA))).tempat).toEqual([]);
    });

    it("pengusul tidak bisa mengonfirmasi Tempat usulannya sendiri", async () => {
      const pengusul = t.pengguna();
      const id = await usulanTempat(pengusul);

      await expect(
        pengusul.konfirmasi.beri({ jenis: "tempat", id, nilai: "benar" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });

  describe("batas Usulan harian", () => {
    it("Usulan Tempat ikut dihitung dalam batas harian", async () => {
      const akunBaru = t.pengguna({ dibuatPada: new Date("2026-12-15T12:00:00+07:00") });
      for (let i = 0; i < 5; i++) {
        await usulanTempat(akunBaru, utara(AULA, i * 200), `Aula ${i}`);
      }

      expect(await akunBaru.usulan.jatah()).toMatchObject({ batas: 5, terpakai: 5, sisa: 0 });
      await expect(usulanTempat(akunBaru, utara(AULA, 2000), "Aula Baru")).rejects.toMatchObject({
        code: "TOO_MANY_REQUESTS",
        message: "Akun baru dibatasi 5 Usulan per hari. Coba lagi besok.",
      });
    });

    it("jawaban duplikat tidak memakai jatah", async () => {
      await tanamDiAula("Aula Serbaguna");
      const pengguna = t.pengguna();

      const hasil = await pengguna.tempat.usulkan({
        jenis: "gedung",
        nama: "Aula Serbaguna",
        lokasi: AULA,
      });

      expect(hasil.hasil).toBe("duplikat");
      expect(await pengguna.usulan.jatah()).toMatchObject({ terpakai: 0 });
    });
  });

  it("pengusul bisa langsung mengusulkan Kajian di Tempat Usulan miliknya", async () => {
    const pengusul = t.pengguna();
    const tempatId = await usulanTempat(pengusul);

    const hasil = await pengusul.kajian.usulkan({
      tempatId,
      judul: "Kajian Remaja",
      pola: { jenis: "mingguan", hari: ["rabu"] },
      waktu: { jenis: "jam", jam: "19:30" },
      pemateri: [],
    });

    expect(hasil.hasil).toBe("dibuat");
    const detail = await t.anonim().tempat.detail({ id: tempatId });
    expect(detail.kajian.map((k) => [k.judul, k.status])).toEqual([["Kajian Remaja", "usulan"]]);
  });

  describe("antrean Admin", () => {
    it("Usulan Tempat muncul di antrean dengan patokan, koordinat, skor Konfirmasi dan pengusul", async () => {
      const pengusul = t.pengguna({ namaTampilan: "Fulan" });
      const hasil = await pengusul.tempat.usulkan({
        jenis: "gedung",
        nama: "Aula Serbaguna RW 05",
        patokan: "Belakang pos ronda",
        lokasi: AULA,
      });
      const id = hasil.hasil === "dibuat" ? hasil.tempat.id : "";
      await t.pengguna().konfirmasi.beri({ jenis: "tempat", id, nilai: "benar" });
      const saya = (await pengusul.profil.saya())!;
      const admin = t.admin();

      expect(await admin.admin.antrean.daftar({ jenis: "tempat" })).toEqual([
        {
          id,
          judul: "Aula Serbaguna RW 05",
          subjudul: "Gedung",
          rincian: [
            { label: "Patokan", nilai: "Belakang pos ronda" },
            { label: "Koordinat", nilai: "-6.170200, 106.831300" },
            { label: "Zona waktu", nilai: "WIB" },
          ],
          tautan: { label: "Lihat Tempat", href: `/tempat/${id}` },
          pengusul: { id: saya.id, namaTampilan: "Fulan", terverifikasi: 0, ditolak: 0 },
          konfirmasi: { benar: 1, tidakSesuai: 0 },
          dibuatPada: "2026-12-15T12:00:00.000Z",
        },
      ]);
      expect(await admin.admin.antrean.ringkasan()).toContainEqual({
        jenis: "tempat",
        label: "Tempat",
        jumlah: 1,
      });
    });

    it("Tempat Terverifikasi (misal hasil impor OSM) tidak masuk antrean", async () => {
      await tanamDiAula("Masjid Al-Ikhlas");

      expect(await t.admin().admin.antrean.daftar({ jenis: "tempat" })).toEqual([]);
    });

    it("Admin menyetujui Usulan Tempat: Terverifikasi dan keluar dari antrean", async () => {
      const id = await usulanTempat();
      const admin = t.admin();

      expect(
        await admin.admin.antrean.putuskan({ jenis: "tempat", id, keputusan: "setujui" }),
      ).toEqual({ status: "terverifikasi" });

      expect((await t.anonim().tempat.detail({ id })).status).toBe("terverifikasi");
      expect(await admin.admin.antrean.daftar({ jenis: "tempat" })).toEqual([]);
      await expect(
        admin.admin.antrean.putuskan({ jenis: "tempat", id, keputusan: "tolak" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("Admin menolak Usulan Tempat: hilang dari publik dan dihitung untuk Ditahan", async () => {
      const pengusul = t.pengguna();
      const sisa = await usulanTempat(pengusul, utara(AULA, 1000), "Aula Sisa");
      const admin = t.admin();
      for (let i = 0; i < 3; i++) {
        const id = await usulanTempat(pengusul, utara(AULA, i * 200), `Aula ${i}`);
        await admin.admin.antrean.putuskan({ jenis: "tempat", id, keputusan: "tolak" });
        await expect(t.anonim().tempat.detail({ id })).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      }

      // Tiga Ditolak: akun Ditahan, Usulan Tempat sisanya ikut tersembunyi.
      await expect(t.anonim().tempat.detail({ id: sisa })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(await admin.admin.antrean.daftar({ jenis: "tempat" })).toEqual([]);
    });
  });
});
