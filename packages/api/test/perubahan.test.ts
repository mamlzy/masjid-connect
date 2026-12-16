import type { RouterClient } from "@orpc/server";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamTempat } from "./support/tanam.ts";

type Klien = RouterClient<AppRouter>;

// Jam test default: Selasa 2026-12-15 19:00 WIB. Kajian contoh: tiap Rabu 19:30.
const RABU = "2026-12-16";

describe("perubahan.catat", () => {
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

  /** Pengguna dengan satu Usulan Kajian yang disetujui Admin. */
  async function penggunaTepercaya(
    tempatId: string,
    akun?: Parameters<typeof t.pengguna>[0],
  ): Promise<Klien> {
    const klien = t.pengguna(akun);
    const hasil = await klien.kajian.usulkan({
      tempatId,
      judul: "Kajian Lain",
      pola: { kind: "weekly", days: ["saturday"] },
      waktu: { kind: "fixed", time: "08:00" },
      pemateri: [],
      bukanDuplikat: true,
    });
    if (hasil.hasil !== "dibuat") throw new Error("duplikat");
    await t
      .admin()
      .admin.antrean.putuskan({ jenis: "kajian", id: hasil.kajian.id, keputusan: "setujui" });
    return klien;
  }

  const sesiDi = async (tempatId: string, kajianId: string, tanggal = RABU) => {
    const detail = await t.anonim().tempat.detail({ id: tempatId, tanggal });
    return detail.kajian.find((k) => k.id === kajianId)?.sesi.find((s) => s.tanggal === tanggal);
  };

  it("menolak Pengguna yang belum punya Usulan Terverifikasi", async () => {
    const { kajian } = await siapkan();
    await expect(
      t.pengguna().perubahan.catat({ kajianId: kajian.id, tanggal: RABU, jenis: "cancelled" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Perubahan bisa dicatat setelah minimal satu Usulanmu Terverifikasi",
    });
    await expect(
      t.anonim().perubahan.catat({ kajianId: kajian.id, tanggal: RABU, jenis: "cancelled" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("Usulan yang masih menunggu belum cukup", async () => {
    const { tempat, kajian } = await siapkan();
    const klien = t.pengguna();
    await klien.kajian.usulkan({
      tempatId: tempat.id,
      judul: "Kajian Lain",
      pola: { kind: "weekly", days: ["saturday"] },
      waktu: { kind: "fixed", time: "08:00" },
      pemateri: [],
      bukanDuplikat: true,
    });
    await expect(
      klien.perubahan.catat({ kajianId: kajian.id, tanggal: RABU, jenis: "cancelled" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("libur langsung tampil di Sesi sebagai info jamaah", async () => {
    const { tempat, kajian } = await siapkan();
    const klien = await penggunaTepercaya(tempat.id);
    const hasil = await klien.perubahan.catat({
      kajianId: kajian.id,
      tanggal: RABU,
      jenis: "cancelled",
    });
    expect(hasil).toMatchObject({ hasil: "dicatat" });
    expect(await sesiDi(tempat.id, kajian.id)).toMatchObject({
      libur: true,
      berubah: true,
      perubahan: [{ id: hasil.perubahan.id, jenis: "cancelled", status: "proposed" }],
    });
  });

  it("menolak Sesi yang sudah lewat atau lebih dari 30 hari ke depan (jam palsu)", async () => {
    const { tempat, kajian } = await siapkan();
    const klien = await penggunaTepercaya(tempat.id);
    const catat = (tanggal: string) =>
      klien.perubahan.catat({ kajianId: kajian.id, tanggal, jenis: "cancelled" });

    await expect(catat("2026-12-09")).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Sesi ini sudah lewat",
    });
    // Rabu 2027-01-20 = 36 hari lagi; Rabu 2027-01-13 = 29 hari lagi.
    await expect(catat("2027-01-20")).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Perubahan hanya bisa dicatat untuk Sesi dalam 30 hari ke depan",
    });
    await expect(catat("2027-01-13")).resolves.toMatchObject({ hasil: "dicatat" });
    await expect(catat("2026-12-17")).rejects.toMatchObject({
      message: "Tidak ada Sesi pada tanggal ini",
    });

    // Rabu 19:45: Sesi hari ini sudah mulai.
    t.clock.set("2026-12-16T19:45:00+07:00");
    await expect(catat(RABU)).rejects.toMatchObject({ message: "Sesi ini sudah lewat" });
    // Sebulan kemudian, Sesi 2027-01-20 sudah masuk jangkauan.
    t.clock.set("2026-12-30T10:00:00+07:00");
    await expect(catat("2027-01-20")).resolves.toMatchObject({ hasil: "dicatat" });
  });

  it("ganti Pemateri menampilkan pengganti (termasuk Pemateri baru) dan Pemateri semula", async () => {
    const { tempat, kajian, ustadz } = await siapkan();
    const pengganti = await tanamPemateri(t.db, { name: "Budi Santoso", status: "verified" });
    const klien = await penggunaTepercaya(tempat.id);
    await klien.perubahan.catat({
      kajianId: kajian.id,
      tanggal: RABU,
      jenis: "speaker_changed",
      pemateri: [{ id: pengganti.id }, { baru: { nama: "Hasan", gelar: "Ustadz" } }],
    });
    const sesi = await sesiDi(tempat.id, kajian.id);
    expect(sesi?.pemateri.map((p) => [p.nama, p.status])).toEqual([
      ["Budi Santoso", "verified"],
      ["Hasan", "proposed"],
    ]);
    expect(sesi?.pemateriSemula?.map((p) => p.id)).toEqual([ustadz.id]);
    expect(sesi?.perubahan).toMatchObject([{ jenis: "speaker_changed", status: "proposed" }]);
  });

  it("ganti jam menggeser Sesi ke jam baru", async () => {
    const { tempat, kajian } = await siapkan();
    const klien = await penggunaTepercaya(tempat.id);
    await expect(
      klien.perubahan.catat({
        kajianId: kajian.id,
        tanggal: RABU,
        jenis: "time_changed",
        jam: "19:30",
      }),
    ).rejects.toMatchObject({ message: "Jam baru sama dengan jadwal biasanya" });
    await klien.perubahan.catat({
      kajianId: kajian.id,
      tanggal: RABU,
      jenis: "time_changed",
      jam: "20:15",
    });
    expect(await sesiDi(tempat.id, kajian.id)).toMatchObject({
      jamMulai: "20:15",
      mulai: "2026-12-16T13:15:00.000Z",
      perubahan: [{ jenis: "time_changed", status: "proposed" }],
    });
  });

  it("Kajian yang tidak tampil tidak bisa diberi Perubahan", async () => {
    const { tempat } = await siapkan();
    const ditolak = await tanamKajian(t.db, { tempatId: tempat.id, status: "rejected" });
    const klien = await penggunaTepercaya(tempat.id);
    await expect(
      klien.perubahan.catat({ kajianId: ditolak.id, tanggal: "2026-12-22", jenis: "cancelled" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("Perubahan yang sama tidak dicatat dua kali", async () => {
    const { tempat, kajian } = await siapkan();
    const a = await penggunaTepercaya(tempat.id);
    const b = await penggunaTepercaya(tempat.id);
    const isian = { kajianId: kajian.id, tanggal: RABU, jenis: "cancelled" } as const;
    const pertama = await a.perubahan.catat(isian);
    expect(await b.perubahan.catat(isian)).toEqual({
      hasil: "sudah_ada",
      perubahan: pertama.perubahan,
    });
    expect((await sesiDi(tempat.id, kajian.id))?.perubahan).toHaveLength(1);
    expect((await b.usulan.jatah()).terpakai).toBe(1); // hanya Usulan Kajian-nya
  });

  it("memakai batas harian Usulan", async () => {
    const { tempat, kajian } = await siapkan();
    // Akun berumur 1 jam: batas 5 Usulan per hari.
    const klien = await penggunaTepercaya(tempat.id, {
      dibuatPada: new Date("2026-12-15T18:00:00+07:00"),
    });
    expect((await klien.usulan.jatah()).terpakai).toBe(1);
    await klien.perubahan.catat({ kajianId: kajian.id, tanggal: RABU, jenis: "cancelled" });
    expect((await klien.usulan.jatah()).terpakai).toBe(2);

    // Kajian + libur + tiga ganti jam = 5; yang keenam ditolak.
    const rabu = ["2026-12-23", "2026-12-30", "2027-01-06"];
    for (const tanggal of rabu) {
      await klien.perubahan.catat({
        kajianId: kajian.id,
        tanggal,
        jenis: "time_changed",
        jam: "20:00",
      });
    }
    await expect(
      klien.perubahan.catat({
        kajianId: kajian.id,
        tanggal: "2027-01-13",
        jenis: "time_changed",
        jam: "20:00",
      }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("bolehCatat memberi tahu form apakah Pengguna sudah boleh mencatat", async () => {
    const { tempat } = await siapkan();
    expect(await t.pengguna().perubahan.bolehCatat()).toEqual({
      boleh: false,
      alasan: "Perubahan bisa dicatat setelah minimal satu Usulanmu Terverifikasi",
    });
    const klien = await penggunaTepercaya(tempat.id);
    expect(await klien.perubahan.bolehCatat()).toEqual({ boleh: true, alasan: null });
  });
});

describe("Konfirmasi dan antrean Admin untuk Perubahan", () => {
  const t = useSeam1();

  async function siapkanLibur() {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["wednesday"] },
    });
    const pengusul = t.pengguna({ namaTampilan: "Abu Hasan" });
    const usul = await pengusul.kajian.usulkan({
      tempatId: tempat.id,
      judul: "Kajian Lain",
      pola: { kind: "weekly", days: ["saturday"] },
      waktu: { kind: "fixed", time: "08:00" },
      pemateri: [],
      bukanDuplikat: true,
    });
    if (usul.hasil !== "dibuat") throw new Error("duplikat");
    await t
      .admin()
      .admin.antrean.putuskan({ jenis: "kajian", id: usul.kajian.id, keputusan: "setujui" });
    const { perubahan } = await pengusul.perubahan.catat({
      kajianId: kajian.id,
      tanggal: RABU,
      jenis: "cancelled",
    });
    return { tempat, kajian, perubahan, pengusul };
  }

  const sesiRabu = async (tempatId: string) =>
    (await t.anonim().tempat.detail({ id: tempatId, tanggal: RABU })).kajian[0]?.sesi.find(
      (s) => s.tanggal === RABU,
    );

  it("Konfirmasi benar menjadikannya Terverifikasi", async () => {
    const { tempat, perubahan } = await siapkanLibur();
    for (let i = 0; i < 3; i++) {
      await t
        .pengguna()
        .konfirmasi.beri({ jenis: "exception", id: perubahan.id, nilai: "correct" });
    }
    expect(await sesiRabu(tempat.id)).toMatchObject({
      libur: true,
      perubahan: [{ id: perubahan.id, status: "verified" }],
    });
  });

  it("Perubahan Ditolak berhenti memengaruhi Sesi", async () => {
    const { tempat, perubahan } = await siapkanLibur();
    for (let i = 0; i < 3; i++) {
      await t
        .pengguna()
        .konfirmasi.beri({ jenis: "exception", id: perubahan.id, nilai: "incorrect" });
    }
    expect(await sesiRabu(tempat.id)).toMatchObject({
      libur: false,
      berubah: false,
      perubahan: [],
    });
  });

  it("muncul di antrean Admin dengan konteks Sesi, lalu bisa disetujui", async () => {
    const { tempat, kajian, perubahan } = await siapkanLibur();
    const admin = t.admin();
    expect(await admin.admin.antrean.ringkasan()).toContainEqual({
      jenis: "perubahan",
      label: "Perubahan",
      jumlah: 1,
    });
    expect(await admin.admin.antrean.daftar({ jenis: "perubahan" })).toEqual([
      {
        id: perubahan.id,
        judul: "Libur · Tafsir Juz 'Amma",
        subjudul: "Masjid Al Ikhlas",
        rincian: [
          { label: "Perubahan", nilai: "Libur" },
          { label: "Sesi", nilai: "Rabu, 16 Desember 2026 · 19:30 WIB" },
          { label: "Jadwal biasa", nilai: "Setiap Rabu · 19:30 WIB" },
        ],
        tautan: { label: "Lihat Kajian", href: `/kajian/${kajian.id}` },
        pengusul: expect.objectContaining({ namaTampilan: "Abu Hasan", terverifikasi: 1 }),
        konfirmasi: { benar: 0, tidakSesuai: 0 },
        dibuatPada: expect.any(String),
      },
    ]);

    await admin.admin.antrean.putuskan({
      jenis: "perubahan",
      id: perubahan.id,
      keputusan: "setujui",
    });
    expect(await admin.admin.antrean.daftar({ jenis: "perubahan" })).toEqual([]);
    expect(await sesiRabu(tempat.id)).toMatchObject({
      libur: true,
      perubahan: [{ status: "verified" }],
    });
    await expect(
      admin.admin.antrean.putuskan({ jenis: "perubahan", id: perubahan.id, keputusan: "tolak" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("ditolak Admin: Sesi kembali normal", async () => {
    const { tempat, perubahan } = await siapkanLibur();
    await t
      .admin()
      .admin.antrean.putuskan({ jenis: "perubahan", id: perubahan.id, keputusan: "tolak" });
    expect(await sesiRabu(tempat.id)).toMatchObject({ libur: false, perubahan: [] });
  });

  it("ganti Pemateri dan ganti jam dirinci di antrean", async () => {
    const { kajian, pengusul } = await siapkanLibur();
    const pengganti = await tanamPemateri(t.db, {
      name: "Budi Santoso",
      honorific: "Ustadz",
      status: "verified",
    });
    t.clock.advance(60_000);
    await pengusul.perubahan.catat({
      kajianId: kajian.id,
      tanggal: "2026-12-23",
      jenis: "speaker_changed",
      pemateri: [{ id: pengganti.id }],
    });
    t.clock.advance(60_000);
    await pengusul.perubahan.catat({
      kajianId: kajian.id,
      tanggal: "2026-12-30",
      jenis: "time_changed",
      jam: "20:00",
    });
    const daftar = await t.admin().admin.antrean.daftar({ jenis: "perubahan" });
    expect(daftar.map((i) => [i.judul, i.rincian[0]])).toEqual([
      ["Libur · Tafsir Juz 'Amma", { label: "Perubahan", nilai: "Libur" }],
      [
        "Ganti Pemateri · Tafsir Juz 'Amma",
        { label: "Perubahan", nilai: "Ganti Pemateri: Ust. Budi Santoso" },
      ],
      ["Ganti jam · Tafsir Juz 'Amma", { label: "Perubahan", nilai: "Ganti jam: 20:00 WIB" }],
    ]);
  });
});
