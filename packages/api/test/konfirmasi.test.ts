import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

describe("konfirmasi", () => {
  const t = useSeam1();

  /** Usulan Kajian (Rabu 19:30) milik `pengusul`, di Tempat Terverifikasi. */
  async function usulanKajian(pengusul = t.pengguna()) {
    const tempat = await tanamTempat(t.db);
    const hasil = await pengusul.kajian.usulkan({
      tempatId: tempat.id,
      judul: "Tafsir Juz 'Amma",
      pola: { kind: "weekly", days: ["wednesday"] },
      waktu: { kind: "fixed", time: "19:30" },
      pemateri: [],
    });
    if (hasil.hasil !== "dibuat") throw new Error("duplikat");
    return { tempat, kajianId: hasil.kajian.id };
  }

  /** Tiga Konfirmasi tidak sesuai: skor −3, Ditolak. */
  async function tolak(kajianId: string) {
    for (let i = 0; i < 3; i++) {
      await t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "incorrect" });
    }
  }

  it("Pengguna lain bisa memberi Konfirmasi benar pada Usulan Kajian", async () => {
    const { kajianId } = await usulanKajian();

    const hasil = await t
      .pengguna()
      .konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });

    expect(hasil).toEqual({
      id: kajianId,
      status: "proposed",
      benar: 1,
      tidakSesuai: 0,
      saya: "correct",
      usulanSaya: false,
    });
  });

  it("satu akun hanya punya satu Konfirmasi per Usulan, dan bisa diubah", async () => {
    const { kajianId } = await usulanKajian();
    const penilai = t.pengguna();

    await penilai.konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
    await penilai.konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
    const diubah = await penilai.konfirmasi.beri({
      jenis: "lecture",
      id: kajianId,
      nilai: "incorrect",
    });

    expect(diubah).toMatchObject({ benar: 0, tidakSesuai: 1, saya: "incorrect" });
  });

  it("pengusul tidak bisa mengonfirmasi Usulannya sendiri", async () => {
    const pengusul = t.pengguna();
    const { kajianId } = await usulanKajian(pengusul);

    await expect(
      pengusul.konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Kamu tidak bisa mengonfirmasi Usulanmu sendiri",
    });
    const [ringkas] = await pengusul.konfirmasi.lihat({ jenis: "lecture", ids: [kajianId] });
    expect(ringkas).toMatchObject({ benar: 0, usulanSaya: true, saya: null });
  });

  it("anonim harus masuk dulu untuk memberi Konfirmasi", async () => {
    const { kajianId } = await usulanKajian();
    await expect(
      t.anonim().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("Usulan Kajian Terverifikasi tepat pada Konfirmasi benar ketiga", async () => {
    const { tempat, kajianId } = await usulanKajian();
    const beri = () =>
      t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });

    expect((await beri()).status).toBe("proposed");
    expect((await beri()).status).toBe("proposed");
    expect(await beri()).toMatchObject({ status: "verified", benar: 3, tidakSesuai: 0 });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    expect(detail.kajian.map((k) => k.status)).toEqual(["verified"]);
  });

  it("Terverifikasi juga butuh skor bersih ≥ +3", async () => {
    const { kajianId } = await usulanKajian();
    const beri = (nilai: "correct" | "incorrect") =>
      t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai });

    await beri("incorrect");
    await beri("correct");
    await beri("correct");
    // 3 benar, 1 tidak sesuai: skor +2.
    expect(await beri("correct")).toMatchObject({ status: "proposed", benar: 3, tidakSesuai: 1 });
    expect(await beri("correct")).toMatchObject({ status: "verified", benar: 4 });
  });

  it("Usulan Ditolak tepat pada skor bersih −3", async () => {
    const { tempat, kajianId } = await usulanKajian();
    const beri = (nilai: "correct" | "incorrect") =>
      t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai });

    await beri("correct");
    await beri("incorrect");
    await beri("incorrect");
    expect(await beri("incorrect")).toMatchObject({ status: "proposed", tidakSesuai: 3 });
    expect(await beri("incorrect")).toMatchObject({ status: "rejected", tidakSesuai: 4 });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    expect(detail.kajian).toEqual([]);
    // Data Ditolak tidak bisa dikonfirmasi lagi.
    await expect(beri("correct")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  describe("ambang di Pengaturan", () => {
    it("default 3 Konfirmasi dan skor +3, hanya Admin yang bisa mengubah", async () => {
      expect(await t.anonim().pengaturan.ambang()).toEqual({ ambangKonfirmasi: 3, ambangSkor: 3 });
      await expect(
        t.pengguna().pengaturan.ubahAmbang({ ambangKonfirmasi: 1, ambangSkor: 1 }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        t.admin().pengaturan.ubahAmbang({ ambangKonfirmasi: 0, ambangSkor: 1 }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("ambang baru langsung berlaku untuk Konfirmasi berikutnya", async () => {
      const { kajianId } = await usulanKajian();
      await t.admin().pengaturan.ubahAmbang({ ambangKonfirmasi: 2, ambangSkor: 2 });
      expect(await t.anonim().pengaturan.ambang()).toEqual({ ambangKonfirmasi: 2, ambangSkor: 2 });

      const beri = () =>
        t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
      expect((await beri()).status).toBe("proposed");
      expect((await beri()).status).toBe("verified");
    });

    it("ambang yang diturunkan langsung memindahkan Usulan yang sudah memenuhinya", async () => {
      const { tempat, kajianId } = await usulanKajian();
      const lain = await usulanKajian();
      await t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
      await t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
      await t
        .pengguna()
        .konfirmasi.beri({ jenis: "lecture", id: lain.kajianId, nilai: "incorrect" });

      await t.admin().pengaturan.ubahAmbang({ ambangKonfirmasi: 2, ambangSkor: 1 });

      const detail = await t.anonim().tempat.detail({ id: tempat.id });
      expect(detail.kajian.map((k) => k.status)).toEqual(["verified"]);
      const ditolak = await t.anonim().tempat.detail({ id: lain.tempat.id });
      expect(ditolak.kajian).toEqual([]);
    });
  });

  it("Pemateri baru ikut Terverifikasi saat Kajian-nya Terverifikasi", async () => {
    const tempat = await tanamTempat(t.db);
    const hasil = await t.pengguna().kajian.usulkan({
      tempatId: tempat.id,
      judul: "Kajian Fiqih",
      pola: { kind: "weekly", days: ["wednesday"] },
      waktu: { kind: "fixed", time: "19:30" },
      pemateri: [{ baru: { nama: "Abdul Somad", gelar: "Ustadz" } }],
    });
    if (hasil.hasil !== "dibuat") throw new Error("duplikat");
    const statusPemateri = async () =>
      (await t.anonim().tempat.detail({ id: tempat.id })).pemateri.map((p) => p.status);

    for (let i = 0; i < 2; i++) {
      await t
        .pengguna()
        .konfirmasi.beri({ jenis: "lecture", id: hasil.kajian.id, nilai: "correct" });
    }
    expect(await statusPemateri()).toEqual(["proposed"]);
    await t.pengguna().konfirmasi.beri({ jenis: "lecture", id: hasil.kajian.id, nilai: "correct" });
    expect(await statusPemateri()).toEqual(["verified"]);
  });

  describe("Ditahan", () => {
    it("akun dengan 3 Usulan Ditolak menjadi Ditahan dan Usulan lainnya tersembunyi", async () => {
      const pengusul = t.pengguna();
      const sisa = await usulanKajian(pengusul);
      const ditolak = [await usulanKajian(pengusul), await usulanKajian(pengusul)];
      const ketiga = await usulanKajian(pengusul);
      for (const u of ditolak) await tolak(u.kajianId);

      // Dua Ditolak: belum Ditahan, Usulan lain masih tampil.
      expect((await t.anonim().tempat.detail({ id: sisa.tempat.id })).kajian).toHaveLength(1);

      await tolak(ketiga.kajianId);
      expect((await t.anonim().tempat.detail({ id: sisa.tempat.id })).kajian).toEqual([]);
      await expect(
        t.pengguna().konfirmasi.beri({ jenis: "lecture", id: sisa.kajianId, nilai: "correct" }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("Konfirmasi dari akun Ditahan tidak dihitung", async () => {
      const { kajianId } = await usulanKajian();
      await t
        .pengguna({ ditahan: true })
        .konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
      await t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });

      const [ringkas] = await t.anonim().konfirmasi.lihat({ jenis: "lecture", ids: [kajianId] });
      expect(ringkas).toMatchObject({ benar: 1, status: "proposed" });
    });
  });
});
