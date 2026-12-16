import { describe, expect, it } from "vitest";

import { imporTempatOsm } from "../src/osm/impor.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB. Kajian contoh: tiap Rabu 19:30.
const RABU = "2026-12-16";
const KAMIS = "2026-12-17";

describe("Usulan Edit Kajian", () => {
  const t = useSeam1();

  async function siapkan() {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const ustadz = await tanamPemateri(t.db, { name: "Ahmad Fauzan" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["wednesday"] },
      pemateri: [ustadz.id],
    });
    return { tempat, ustadz, kajian };
  }

  const kajianDi = async (tempatId: string, kajianId: string, tanggal = RABU) =>
    (await t.anonim().tempat.detail({ id: tempatId, tanggal })).kajian.find(
      (k) => k.id === kajianId,
    );

  it("tidak mengubah data sebelum Terverifikasi; data lama tampil dengan ringkasan usulan", async () => {
    const { tempat, kajian } = await siapkan();

    const hasil = await t.pengguna().usulanEdit.usulkanKajian({
      kajianId: kajian.id,
      pola: { kind: "weekly", days: ["thursday"] },
      waktu: { kind: "fixed", time: "20:00" },
    });
    expect(hasil.hasil).toBe("dibuat");

    const lama = await kajianDi(tempat.id, kajian.id);
    expect(lama?.pola).toEqual({ kind: "weekly", days: ["wednesday"] });
    expect(lama?.sesi.map((s) => [s.tanggal, s.jamMulai])).toEqual([[RABU, "19:30"]]);

    const usulan = await t.anonim().usulanEdit.daftar({ tempatId: tempat.id });
    expect(usulan).toEqual([
      expect.objectContaining({
        id: hasil.usulanEdit.id,
        target: { jenis: "kajian", id: kajian.id },
        berhenti: false,
        rincian: [
          {
            label: "Jadwal",
            lama: "Setiap Rabu · 19:30 WIB",
            baru: "Setiap Kamis · 20:00 WIB",
          },
        ],
      }),
    ]);
    expect(await t.anonim().usulanEdit.daftar({ kajianId: kajian.id })).toHaveLength(1);
  });

  async function konfirmasiBenar(id: string, jumlah = 3) {
    for (let i = 0; i < jumlah; i++) {
      await t.pengguna().konfirmasi.beri({ jenis: "edit_proposal", id, nilai: "correct" });
    }
  }

  it("menerapkan perubahan setelah Terverifikasi lewat Konfirmasi", async () => {
    const { tempat, kajian } = await siapkan();
    const pengganti = await tanamPemateri(t.db, { name: "Budi Santoso" });
    const { usulanEdit } = await t.pengguna().usulanEdit.usulkanKajian({
      kajianId: kajian.id,
      pola: { kind: "weekly", days: ["thursday"] },
      waktu: { kind: "fixed", time: "20:00" },
      pemateri: [{ id: pengganti.id }],
      tema: "Kitab Riyadhus Shalihin",
      audiens: "men",
    });

    await konfirmasiBenar(usulanEdit.id);

    const baru = await kajianDi(tempat.id, kajian.id);
    expect(baru).toMatchObject({
      pola: { kind: "weekly", days: ["thursday"] },
      tema: "Kitab Riyadhus Shalihin",
      audiens: "men",
      pemateri: [expect.objectContaining({ id: pengganti.id })],
    });
    expect(baru?.sesi.map((s) => [s.tanggal, s.jamMulai])).toEqual([[KAMIS, "20:00"]]);
    expect(await t.anonim().usulanEdit.daftar({ tempatId: tempat.id })).toEqual([]);
  });

  it("menerapkan perubahan setelah disetujui Admin", async () => {
    const { tempat, kajian } = await siapkan();
    const { usulanEdit } = await t.pengguna().usulanEdit.usulkanKajian({
      kajianId: kajian.id,
      judul: "Tafsir Al-Mulk",
    });

    const admin = t.admin();
    const antrean = await admin.admin.antrean.daftar({ jenis: "usulan_edit" });
    expect(antrean).toEqual([
      expect.objectContaining({
        id: usulanEdit.id,
        judul: "Edit Kajian · Tafsir Juz 'Amma",
        subjudul: "Masjid Al Ikhlas",
        rincian: [{ label: "Judul", nilai: "Tafsir Juz 'Amma → Tafsir Al-Mulk" }],
        tautan: { label: "Lihat Kajian", href: `/kajian/${kajian.id}` },
        konfirmasi: { benar: 0, tidakSesuai: 0 },
      }),
    ]);
    await admin.admin.antrean.putuskan({
      jenis: "usulan_edit",
      id: usulanEdit.id,
      keputusan: "setujui",
    });

    expect((await kajianDi(tempat.id, kajian.id))?.judul).toBe("Tafsir Al-Mulk");
    expect(await admin.admin.antrean.daftar({ jenis: "usulan_edit" })).toEqual([]);
  });

  it("ditolak Admin: data tetap, usulan hilang", async () => {
    const { tempat, kajian } = await siapkan();
    const { usulanEdit } = await t.pengguna().usulanEdit.usulkanKajian({
      kajianId: kajian.id,
      judul: "Tafsir Al-Mulk",
    });
    await t
      .admin()
      .admin.antrean.putuskan({ jenis: "usulan_edit", id: usulanEdit.id, keputusan: "tolak" });

    expect((await kajianDi(tempat.id, kajian.id))?.judul).toBe("Tafsir Juz 'Amma");
    expect(await t.anonim().usulanEdit.daftar({ tempatId: tempat.id })).toEqual([]);
  });

  describe("sudah tidak ada (Berhenti)", () => {
    it("setelah Terverifikasi, Kajian Berhenti dan hilang dari peta", async () => {
      const { tempat, kajian } = await siapkan();
      const { usulanEdit } = await t
        .pengguna()
        .usulanEdit.usulkanKajian({ kajianId: kajian.id, berhenti: true });

      const usulan = await t.anonim().usulanEdit.daftar({ kajianId: kajian.id });
      expect(usulan).toEqual([expect.objectContaining({ berhenti: true, rincian: [] })]);
      expect(await kajianDi(tempat.id, kajian.id)).toBeDefined();

      await konfirmasiBenar(usulanEdit.id);

      expect(await kajianDi(tempat.id, kajian.id)).toBeUndefined();
      const peta = await t.anonim().peta.tempat({
        batas: { barat: 106.8, selatan: -6.2, timur: 106.9, utara: -6.1 },
        zoom: 16,
      });
      expect(peta.tempat).toEqual([expect.objectContaining({ id: tempat.id, adaKajian: false })]);
    });

    it("tidak bisa digabung dengan perubahan lain", async () => {
      const { kajian } = await siapkan();
      await expect(
        t.pengguna().usulanEdit.usulkanKajian({ kajianId: kajian.id, berhenti: true, judul: "X" }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Usulan berhenti tidak bisa digabung dengan perubahan lain",
      });
    });

    it("tidak ada kedaluwarsa otomatis: Kajian lama tanpa Konfirmasi tetap tampil", async () => {
      const { tempat, kajian } = await siapkan();
      t.clock.advance(400 * 24 * 60 * 60_000);
      const detail = await t.anonim().tempat.detail({ id: tempat.id });
      expect(detail.kajian.map((k) => k.id)).toEqual([kajian.id]);
    });
  });
});

/** Satu masjid hasil impor OSM (data contoh). */
const fitur = (tags: Record<string, string>, lokasi = { lng: 106.8013, lat: -6.2355 }) => ({
  tipe: "node" as const,
  id: 101,
  lokasi,
  tags: { amenity: "place_of_worship", religion: "muslim", ...tags },
});

describe("Usulan Edit Tempat", () => {
  const t = useSeam1();

  const impor = (f: ReturnType<typeof fitur>) =>
    imporTempatOsm(t.db, [f], { waktu: t.clock.now(), sumber: "contoh" });

  async function setujui(id: string) {
    await t.admin().admin.antrean.putuskan({ jenis: "usulan_edit", id, keputusan: "setujui" });
  }

  it("koreksi Tempat OSM yang Terverifikasi tidak tertimpa impor ulang", async () => {
    await impor(fitur({ name: "Masjid Al Azhr", "addr:street": "Jl. Sisingamangaraja" }));
    const awal = await t.anonim().tempat.dariOsm({ tipe: "node", id: 101 });

    const { usulanEdit } = await t.pengguna().usulanEdit.usulkanTempat({
      tempatId: awal.id,
      nama: "Masjid Agung Al-Azhar",
      lokasi: { lng: 106.8015, lat: -6.2358 },
    });
    // Sebelum Terverifikasi, data lama tetap tampil.
    expect((await t.anonim().tempat.detail({ id: awal.id })).nama).toBe("Masjid Al Azhr");
    expect(await t.anonim().usulanEdit.daftar({ tempatId: awal.id })).toEqual([
      expect.objectContaining({
        target: { jenis: "tempat", id: awal.id },
        rincian: [
          { label: "Nama", lama: "Masjid Al Azhr", baru: "Masjid Agung Al-Azhar" },
          expect.objectContaining({ label: "Posisi", lama: "-6.235500, 106.801300" }),
        ],
      }),
    ]);
    await setujui(usulanEdit.id);

    t.clock.advance(30 * 24 * 60 * 60_000);
    await impor(fitur({ name: "Masjid Al Azhr", "addr:street": "Jl. Sisingamangaraja No. 1" }));

    expect(await t.anonim().tempat.detail({ id: awal.id })).toMatchObject({
      nama: "Masjid Agung Al-Azhar",
      lokasi: { lng: 106.8015, lat: -6.2358 },
      zonaWaktu: "WIB",
      // Kolom yang tidak dikoreksi tetap mengikuti OSM.
      alamat: "Jl. Sisingamangaraja No. 1",
    });
  });

  it("fasilitas bisa diusulkan dan tampil di detail Tempat setelah Terverifikasi", async () => {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const { usulanEdit } = await t.pengguna().usulanEdit.usulkanTempat({
      tempatId: tempat.id,
      fasilitas: ["ablution_area", "motorcycle_parking", "womens_area"],
    });
    expect((await t.anonim().tempat.detail({ id: tempat.id })).fasilitas).toEqual([]);
    expect(await t.anonim().usulanEdit.daftar({ tempatId: tempat.id })).toEqual([
      expect.objectContaining({
        rincian: [
          { label: "Fasilitas", lama: null, baru: "Area akhwat, Parkir motor, Tempat wudhu" },
        ],
      }),
    ]);

    await setujui(usulanEdit.id);

    expect((await t.anonim().tempat.detail({ id: tempat.id })).fasilitas.toSorted()).toEqual([
      "ablution_area",
      "motorcycle_parking",
      "womens_area",
    ]);
  });

  it("menolak posisi di luar Indonesia dan usulan tanpa perubahan", async () => {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const p = t.pengguna();
    await expect(
      p.usulanEdit.usulkanTempat({ tempatId: tempat.id, lokasi: { lat: 1.29, lng: 103.85 } }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Titik ini di luar wilayah Indonesia",
    });
    await expect(
      p.usulanEdit.usulkanTempat({ tempatId: tempat.id, nama: "Masjid Al Ikhlas" }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Tidak ada yang berubah dari data sekarang",
    });
  });
});

describe("Usulan Edit: aturan Usulan", () => {
  const t = useSeam1();

  async function kajianTerverifikasi() {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const kajian = await tanamKajian(t.db, { tempatId: tempat.id, title: "Tafsir Juz 'Amma" });
    return { tempat, kajian };
  }

  it("memakai batas harian Usulan", async () => {
    const { kajian } = await kajianTerverifikasi();
    const akunBaru = t.pengguna({ dibuatPada: t.clock.now() });
    for (let i = 1; i <= 5; i++) {
      await akunBaru.usulanEdit.usulkanKajian({ kajianId: kajian.id, judul: `Judul ${i}` });
    }
    expect(await akunBaru.usulan.jatah()).toMatchObject({ terpakai: 5, sisa: 0 });
    await expect(
      akunBaru.usulanEdit.usulkanKajian({ kajianId: kajian.id, judul: "Judul 6" }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("hanya untuk Kajian yang sudah Terverifikasi", async () => {
    const tempat = await tanamTempat(t.db);
    const kajian = await tanamKajian(t.db, { tempatId: tempat.id, status: "proposed" });
    await expect(
      t.pengguna().usulanEdit.usulkanKajian({ kajianId: kajian.id, judul: "Lain" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("usulan yang sama dari akun lain tidak disimpan dua kali", async () => {
    const { kajian } = await kajianTerverifikasi();
    const isian = { kajianId: kajian.id, waktu: { kind: "fixed" as const, time: "20:00" } };
    const pertama = await t.pengguna().usulanEdit.usulkanKajian(isian);
    const kedua = await t.pengguna().usulanEdit.usulkanKajian(isian);
    expect(kedua).toEqual({ hasil: "sudah_ada", usulanEdit: pertama.usulanEdit });
  });

  it("pengusul tidak bisa mengonfirmasi Usulan Edit-nya sendiri", async () => {
    const { kajian } = await kajianTerverifikasi();
    const pengusul = t.pengguna();
    const { usulanEdit } = await pengusul.usulanEdit.usulkanKajian({
      kajianId: kajian.id,
      judul: "Lain",
    });
    await expect(
      pengusul.konfirmasi.beri({ jenis: "edit_proposal", id: usulanEdit.id, nilai: "correct" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("Ditolak lewat Konfirmasi: data tetap dan dihitung untuk Ditahan", async () => {
    const { tempat, kajian } = await kajianTerverifikasi();
    const pengusul = t.pengguna();
    const ids: string[] = [];
    for (const judul of ["Spam 1", "Spam 2", "Spam 3"]) {
      const { usulanEdit } = await pengusul.usulanEdit.usulkanKajian({
        kajianId: kajian.id,
        judul,
      });
      ids.push(usulanEdit.id);
      for (let i = 0; i < 3; i++) {
        await t
          .pengguna()
          .konfirmasi.beri({ jenis: "edit_proposal", id: usulanEdit.id, nilai: "incorrect" });
      }
    }
    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    expect(detail.kajian.map((k) => k.judul)).toEqual(["Tafsir Juz 'Amma"]);

    // Ditahan: Usulan Edit berikutnya tidak tampil ke publik maupun di antrean Admin.
    await pengusul.usulanEdit.usulkanKajian({ kajianId: kajian.id, judul: "Spam 4" });
    expect(await t.anonim().usulanEdit.daftar({ tempatId: tempat.id })).toEqual([]);
    expect(await t.admin().admin.antrean.daftar({ jenis: "usulan_edit" })).toEqual([]);
    expect((await t.admin().admin.ditahan.daftar()).map((a) => a.usulan.ditolak)).toEqual([3]);
  });

  it("Admin bisa menetapkan Berhenti langsung; Usulan Edit-nya ikut hilang", async () => {
    const { tempat, kajian } = await kajianTerverifikasi();
    await t.pengguna().usulanEdit.usulkanKajian({ kajianId: kajian.id, judul: "Lain" });
    const admin = t.admin();
    await admin.admin.kajian.berhenti({ id: kajian.id });
    expect((await t.anonim().tempat.detail({ id: tempat.id })).kajian).toEqual([]);
    expect(await t.anonim().usulanEdit.daftar({ tempatId: tempat.id })).toEqual([]);
    expect(await admin.admin.antrean.daftar({ jenis: "usulan_edit" })).toEqual([]);
  });
});
