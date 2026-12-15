import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB. Kajian contoh: tiap Rabu 19:30.
const RABU = "2026-12-16";
const KAMIS = "2026-12-17";

describe("Usulan Edit Kajian", () => {
  const t = useSeam1();

  async function siapkan() {
    const tempat = await tanamTempat(t.db, { nama: "Masjid Al Ikhlas" });
    const ustadz = await tanamPemateri(t.db, { nama: "Ahmad Fauzan" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Tafsir Juz 'Amma",
      pola: { jenis: "mingguan", hari: ["rabu"] },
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
      pola: { jenis: "mingguan", hari: ["kamis"] },
      waktu: { jenis: "jam", jam: "20:00" },
    });
    expect(hasil.hasil).toBe("dibuat");

    const lama = await kajianDi(tempat.id, kajian.id);
    expect(lama?.pola).toEqual({ jenis: "mingguan", hari: ["rabu"] });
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
      await t.pengguna().konfirmasi.beri({ jenis: "usulan_edit", id, nilai: "benar" });
    }
  }

  it("menerapkan perubahan setelah Terverifikasi lewat Konfirmasi", async () => {
    const { tempat, kajian } = await siapkan();
    const pengganti = await tanamPemateri(t.db, { nama: "Budi Santoso" });
    const { usulanEdit } = await t.pengguna().usulanEdit.usulkanKajian({
      kajianId: kajian.id,
      pola: { jenis: "mingguan", hari: ["kamis"] },
      waktu: { jenis: "jam", jam: "20:00" },
      pemateri: [{ id: pengganti.id }],
      tema: "Kitab Riyadhus Shalihin",
      audiens: "ikhwan",
    });

    await konfirmasiBenar(usulanEdit.id);

    const baru = await kajianDi(tempat.id, kajian.id);
    expect(baru).toMatchObject({
      pola: { jenis: "mingguan", hari: ["kamis"] },
      tema: "Kitab Riyadhus Shalihin",
      audiens: "ikhwan",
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
});
