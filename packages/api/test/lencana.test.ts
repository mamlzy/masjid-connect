import { readFileSync } from "node:fs";

import type { RouterClient } from "@orpc/server";
import { fotoJamaah, konfirmasi } from "@workspace/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamTempat } from "./support/tanam.ts";

type Klien = RouterClient<AppRouter>;

// Jam test default: Selasa 2026-12-15 19:00 WIB.

const lencanaDiraih = async (klien: Klien) =>
  (await klien.kontribusi.saya()).lencana.filter((l) => l.diraih).map((l) => l.jenis);

async function usulTempat(pengusul: Klien, nama: string, lng: number) {
  const hasil = await pengusul.tempat.usulkan({
    jenis: "gedung",
    nama,
    lokasi: { lat: -6.3, lng },
  });
  if (hasil.hasil !== "dibuat") throw new Error("duplikat");
  return hasil.tempat.id;
}

const mataJamaah = async (klien: Klien) =>
  (await klien.kontribusi.saya()).lencana.find((l) => l.jenis === "mata_jamaah")!;

const berkas = () =>
  new File([readFileSync(new URL("./fixtures/foto/kecil.webp", import.meta.url))], "f.webp", {
    type: "image/webp",
  });

describe("Lencana & Kontribusiku", () => {
  const t = useSeam1();

  let urutanTempat = 0;
  /** Tempat Terverifikasi baru, berjauhan supaya Usulan Kajian tidak dianggap duplikat. */
  const tempatBaru = () => {
    urutanTempat += 1;
    return tanamTempat(t.db, {
      nama: `Masjid ${urutanTempat}`,
      lokasi: { x: 106.8 + urutanTempat * 0.01, y: -6.2 },
    });
  };

  /** Usulan Kajian milik `pengusul` di Tempat baru. */
  async function usulKajian(pengusul: Klien): Promise<string> {
    const tempat = await tempatBaru();
    const hasil = await pengusul.kajian.usulkan({
      tempatId: tempat.id,
      judul: "Tafsir Juz 'Amma",
      pola: { jenis: "mingguan", hari: ["rabu"] },
      waktu: { jenis: "jam", jam: "19:30" },
      pemateri: [],
    });
    if (hasil.hasil !== "dibuat") throw new Error("duplikat");
    return hasil.kajian.id;
  }

  type JenisAntrean = Parameters<Klien["admin"]["antrean"]["putuskan"]>[0]["jenis"];
  const setujui = (jenis: JenisAntrean, id: string) =>
    t.admin().admin.antrean.putuskan({ jenis, id, keputusan: "setujui" });
  const tolak = (jenis: JenisAntrean, id: string) =>
    t.admin().admin.antrean.putuskan({ jenis, id, keputusan: "tolak" });

  it("Pengguna baru belum punya kontribusi atau Lencana", async () => {
    const saya = await t.pengguna().kontribusi.saya();

    expect(saya.jumlah).toEqual({
      kajian: 0,
      tempat: 0,
      perubahan: 0,
      usulanEdit: 0,
      konfirmasi: 0,
      foto: 0,
    });
    expect(saya.lencana.map((l) => [l.jenis, l.nama, l.ambang, l.progres, l.diraih])).toEqual([
      ["langkah_pertama", "Langkah Pertama", 1, 0, false],
      ["penunjuk_jalan", "Penunjuk Jalan", 1, 0, false],
      ["mata_jamaah", "Mata Jamaah", 10, 0, false],
      ["pencatat_majelis", "Pencatat Majelis", 10, 0, false],
      ["juru_foto", "Juru Foto", 10, 0, false],
      ["penjaga_kabar", "Penjaga Kabar", 5, 0, false],
    ]);
    expect(saya.lencana.every((l) => l.diraihPada === null)).toBe(true);
  });

  it("anonim harus masuk untuk melihat Kontribusiku", async () => {
    await expect(t.anonim().kontribusi.saya()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  describe("Langkah Pertama", () => {
    it("diraih saat Kajian usulan sendiri Terverifikasi lewat Konfirmasi", async () => {
      const saya = t.pengguna();
      const kajianId = await usulKajian(saya);
      expect(await lencanaDiraih(saya)).toEqual([]);

      for (let i = 0; i < 3; i++) {
        await t.pengguna().konfirmasi.beri({ jenis: "kajian", id: kajianId, nilai: "benar" });
      }

      const kontribusi = await saya.kontribusi.saya();
      expect(kontribusi.jumlah.kajian).toBe(1);
      expect(await lencanaDiraih(saya)).toEqual(["langkah_pertama"]);
      expect(kontribusi.lencana[0]!.diraihPada).not.toBeNull();
    });

    it("diraih saat Admin menyetujui Kajian usulan sendiri", async () => {
      const saya = t.pengguna();
      await setujui("kajian", await usulKajian(saya));

      expect(await lencanaDiraih(saya)).toEqual(["langkah_pertama"]);
    });

    it("Usulan yang belum terverifikasi atau Ditolak tidak dihitung", async () => {
      const saya = t.pengguna();
      await usulKajian(saya);
      await tolak("kajian", await usulKajian(saya));

      const kontribusi = await saya.kontribusi.saya();
      expect(kontribusi.jumlah.kajian).toBe(0);
      expect(await lencanaDiraih(saya)).toEqual([]);
    });
  });

  describe("Penunjuk Jalan", () => {
    it("diraih saat Tempat baru usulan sendiri Terverifikasi", async () => {
      const saya = t.pengguna();
      const tempatId = await usulTempat(saya, "Aula Pemuda", 106.81);
      expect(await lencanaDiraih(saya)).toEqual([]);

      await setujui("tempat", tempatId);

      expect((await saya.kontribusi.saya()).jumlah.tempat).toBe(1);
      expect(await lencanaDiraih(saya)).toEqual(["penunjuk_jalan"]);
    });

    it("Tempat yang Ditolak tidak dihitung", async () => {
      const saya = t.pengguna();
      await tolak("tempat", await usulTempat(saya, "Aula Palsu", 106.82));

      expect((await saya.kontribusi.saya()).jumlah.tempat).toBe(0);
      expect(await lencanaDiraih(saya)).toEqual([]);
    });
  });

  describe("Pencatat Majelis", () => {
    it("diraih pada Kajian Terverifikasi ke-10, tidak dicabut saat Kajian Berhenti", async () => {
      const saya = t.pengguna();
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) ids.push(await usulKajian(saya));
      for (const id of ids.slice(0, 9)) await setujui("kajian", id);

      let kontribusi = await saya.kontribusi.saya();
      expect(kontribusi.jumlah.kajian).toBe(9);
      expect(kontribusi.lencana.find((l) => l.jenis === "pencatat_majelis")).toMatchObject({
        progres: 9,
        diraih: false,
      });

      await setujui("kajian", ids[9]!);
      expect(await lencanaDiraih(saya)).toEqual(["langkah_pertama", "pencatat_majelis"]);

      await t.admin().admin.kajian.berhenti({ id: ids[0]! });
      kontribusi = await saya.kontribusi.saya();
      expect(kontribusi.jumlah.kajian).toBe(9);
      expect(await lencanaDiraih(saya)).toEqual(["langkah_pertama", "pencatat_majelis"]);
    });
  });

  describe("Mata Jamaah", () => {
    it("dihitung dari Konfirmasi yang sejalan dengan hasil akhir", async () => {
      const pengusul = t.pengguna();
      const saya = t.pengguna();
      const benar = (id: string) => saya.konfirmasi.beri({ jenis: "kajian", id, nilai: "benar" });
      const tidakSesuai = (id: string) =>
        saya.konfirmasi.beri({ jenis: "kajian", id, nilai: "tidak_sesuai" });

      // Sejalan: benar → Terverifikasi (8x), tidak sesuai → Ditolak (1x).
      for (let i = 0; i < 8; i++) {
        const id = await usulKajian(pengusul);
        await benar(id);
        await setujui("kajian", id);
      }
      const palsu = await usulKajian(pengusul);
      await tidakSesuai(palsu);
      await tolak("kajian", palsu);
      // Tidak sejalan: benar → Ditolak, tidak sesuai → Terverifikasi. Menunggu: belum dihitung.
      const keliru1 = await usulKajian(pengusul);
      await benar(keliru1);
      await tolak("kajian", keliru1);
      const keliru2 = await usulKajian(pengusul);
      await tidakSesuai(keliru2);
      await setujui("kajian", keliru2);
      await benar(await usulKajian(pengusul));

      expect((await saya.kontribusi.saya()).jumlah.konfirmasi).toBe(9);
      expect(await mataJamaah(saya)).toMatchObject({ progres: 9, diraih: false });

      // Konfirmasi ke-10 yang sejalan, pada Usulan Tempat yang lalu Terverifikasi.
      const tempat = await pengusul.tempat.usulkan({
        jenis: "gedung",
        nama: "Aula Pemuda",
        lokasi: { lat: -6.3, lng: 106.81 },
      });
      if (tempat.hasil !== "dibuat") throw new Error("duplikat");
      await saya.konfirmasi.beri({ jenis: "tempat", id: tempat.tempat.id, nilai: "benar" });
      await setujui("tempat", tempat.tempat.id);

      expect(await mataJamaah(saya)).toMatchObject({ progres: 10, diraih: true });
      expect(await lencanaDiraih(saya)).toEqual(["mata_jamaah"]);
    });

    it("Konfirmasi atas data yang sudah Terverifikasi ditolak, jadi tidak bisa dikumpulkan", async () => {
      const pengusul = t.pengguna();
      const saya = t.pengguna();
      for (let i = 0; i < 10; i++) {
        const id = await usulKajian(pengusul);
        await setujui("kajian", id);
        await expect(
          saya.konfirmasi.beri({ jenis: "kajian", id, nilai: "benar" }),
        ).rejects.toMatchObject({ code: "CONFLICT" });
      }
      // Tempat dari OpenStreetMap langsung Terverifikasi.
      const osm = await tempatBaru();
      await expect(
        saya.konfirmasi.beri({ jenis: "tempat", id: osm.id, nilai: "benar" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });

      expect(await mataJamaah(saya)).toMatchObject({ progres: 0, diraih: false });
    });

    it("tidak dicabut walau progresnya kemudian turun", async () => {
      const pengusul = t.pengguna();
      const saya = t.pengguna();
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) {
        const id = await usulKajian(pengusul);
        await saya.konfirmasi.beri({ jenis: "kajian", id, nilai: "benar" });
        await setujui("kajian", id);
        ids.push(id);
      }
      // Setelah keputusan, Konfirmasi tidak bisa diubah lewat aplikasi.
      await expect(
        saya.konfirmasi.beri({ jenis: "kajian", id: ids[0]!, nilai: "tidak_sesuai" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
      // Misal data lama yang tidak lagi sejalan: progres turun, Lencana tetap.
      await t.db
        .update(konfirmasi)
        .set({ nilai: "tidak_sesuai" })
        .where(eq(konfirmasi.targetId, ids[0]!));

      expect(await mataJamaah(saya)).toMatchObject({ progres: 9, diraih: true });
    });
  });

  describe("Juru Foto", () => {
    it("diraih pada Foto Jamaah ke-10 dan tidak dicabut saat foto dihapus", async () => {
      const tempat = await tempatBaru();
      const saya = t.pengguna();
      const fotoIds: string[] = [];
      const unggahLima = async () => {
        for (let i = 0; i < 5; i++) {
          fotoIds.push((await saya.foto.unggah({ tempatId: tempat.id, berkas: berkas() })).id);
        }
      };
      // Batas 5 foto per 24 jam: unggah dalam dua hari.
      await unggahLima();
      expect(await lencanaDiraih(saya)).toEqual([]);
      t.clock.advance(25 * 60 * 60_000);
      await unggahLima();

      expect((await saya.kontribusi.saya()).jumlah.foto).toBe(10);
      expect(await lencanaDiraih(saya)).toEqual(["juru_foto"]);

      // Admin menghapus foto (#19 belum punya prosedurnya): langsung ke tabel.
      await t.db
        .update(fotoJamaah)
        .set({ status: "dihapus" })
        .where(eq(fotoJamaah.id, fotoIds[0]!));
      expect((await saya.kontribusi.saya()).jumlah.foto).toBe(9);
      expect(await lencanaDiraih(saya)).toEqual(["juru_foto"]);
    });
  });

  describe("Penjaga Kabar", () => {
    it("diraih pada Perubahan Terverifikasi ke-5; menunggu dan Ditolak tidak dihitung", async () => {
      const tempat = await tempatBaru();
      const rabu = await tanamKajian(t.db, {
        tempatId: tempat.id,
        pola: { jenis: "mingguan", hari: ["rabu"] },
      });
      const kamis = await tanamKajian(t.db, {
        tempatId: tempat.id,
        pola: { jenis: "mingguan", hari: ["kamis"] },
      });
      // Syarat mencatat Perubahan: punya satu Usulan Terverifikasi.
      const saya = t.pengguna();
      await setujui("kajian", await usulKajian(saya));
      const libur = async (kajianId: string, tanggal: string) => {
        const hasil = await saya.perubahan.catat({ kajianId, tanggal, jenis: "libur" });
        return hasil.perubahan.id;
      };

      const rabuIds: string[] = [];
      for (const tanggal of [
        "2026-12-16",
        "2026-12-23",
        "2026-12-30",
        "2027-01-06",
        "2027-01-13",
      ]) {
        rabuIds.push(await libur(rabu.id, tanggal));
      }
      await libur(kamis.id, "2026-12-17");
      await tolak("perubahan", await libur(kamis.id, "2026-12-24"));
      for (const id of rabuIds.slice(0, 4)) await setujui("perubahan", id);

      expect((await saya.kontribusi.saya()).jumlah.perubahan).toBe(4);
      expect(await lencanaDiraih(saya)).toEqual(["langkah_pertama"]);

      await setujui("perubahan", rabuIds[4]!);

      expect((await saya.kontribusi.saya()).jumlah.perubahan).toBe(5);
      expect(await lencanaDiraih(saya)).toEqual(["langkah_pertama", "penjaga_kabar"]);
    });
  });

  it("Usulan Edit Terverifikasi ikut dihitung sebagai kontribusi", async () => {
    const tempat = await tempatBaru();
    const kajian = await tanamKajian(t.db, { tempatId: tempat.id, judul: "Kajian Lama" });
    const saya = t.pengguna();
    const edit = await saya.usulanEdit.usulkanKajian({ kajianId: kajian.id, judul: "Kajian Baru" });
    if (edit.hasil !== "dibuat") throw new Error("sudah ada");
    expect((await saya.kontribusi.saya()).jumlah.usulanEdit).toBe(0);

    await setujui("usulan_edit", edit.usulanEdit.id);

    expect((await saya.kontribusi.saya()).jumlah.usulanEdit).toBe(1);
  });

  describe("profil publik", () => {
    it("menampilkan Lencana yang sudah diraih, urut tampil", async () => {
      const saya = t.pengguna({ namaTampilan: "Fulan" });
      const tempat = await saya.tempat.usulkan({
        jenis: "gedung",
        nama: "Aula Pemuda",
        lokasi: { lat: -6.3, lng: 106.81 },
      });
      if (tempat.hasil !== "dibuat") throw new Error("duplikat");
      await setujui("tempat", tempat.tempat.id);
      await setujui("kajian", await usulKajian(saya));
      const { id } = (await saya.profil.saya())!;

      const profil = await t.anonim().profil.publik({ id });

      expect(profil).toEqual({
        id,
        namaTampilan: "Fulan",
        lencana: [
          { jenis: "langkah_pertama", nama: "Langkah Pertama", diraihPada: expect.any(String) },
          { jenis: "penunjuk_jalan", nama: "Penunjuk Jalan", diraihPada: expect.any(String) },
        ],
      });
    });
  });
});
