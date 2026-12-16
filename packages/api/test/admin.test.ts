import type { RouterClient } from "@orpc/server";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamTempat } from "./support/tanam.ts";

type Klien = RouterClient<AppRouter>;

// Jam test default: Selasa 2026-12-15 19:00 WIB.

async function usulkanKajian(
  pengusul: Klien,
  tempatId: string,
  judul = "Tafsir Juz 'Amma",
  pemateri: Parameters<Klien["kajian"]["usulkan"]>[0]["pemateri"] = [],
) {
  const hasil = await pengusul.kajian.usulkan({
    tempatId,
    judul,
    pola: { kind: "weekly", days: ["wednesday"] },
    waktu: { kind: "fixed", time: "19:30" },
    pemateri,
    bukanDuplikat: true,
  });
  if (hasil.hasil !== "dibuat") throw new Error("duplikat");
  return hasil.kajian.id;
}

describe("panel Admin", () => {
  const t = useSeam1();

  /** Pengusul dengan tiga Usulan Kajian yang ditolak Admin (jadi Ditahan) dan satu sisa. */
  async function akunDitahan(namaTampilan = "Spammer") {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const klien = t.pengguna({ namaTampilan });
    const sisa = await usulkanKajian(klien, tempat.id, "Kajian Sisa");
    const admin = t.admin();
    for (const judul of ["Spam 1", "Spam 2", "Spam 3"]) {
      t.clock.advance(60_000);
      const id = await usulkanKajian(klien, tempat.id, judul);
      await admin.admin.antrean.putuskan({ jenis: "kajian", id, keputusan: "tolak" });
    }
    const { id } = (await klien.profil.saya())!;
    return { id, klien, tempat, sisa, admin };
  }

  const judulDi = async (tempatId: string) =>
    (await t.anonim().tempat.detail({ id: tempatId })).kajian.map((k) => k.judul);

  const judulDetail = async (tempatId: string) =>
    (await t.anonim().tempat.detail({ id: tempatId })).kajian;

  describe("akses", () => {
    it("hanya Admin yang bisa memanggil prosedur Admin", async () => {
      const id = "00000000-0000-4000-8000-000000000000";
      const panggil = (k: Klien) => [
        () => k.admin.antrean.ringkasan(),
        () => k.admin.antrean.daftar({ jenis: "kajian" }),
        () => k.admin.antrean.putuskan({ jenis: "kajian", id, keputusan: "setujui" }),
        () => k.admin.kajian.berhenti({ id }),
        () => k.admin.ditahan.daftar(),
        () => k.admin.ditahan.pulihkan({ penggunaId: "x" }),
        () => k.admin.ditahan.pertahankan({ penggunaId: "x" }),
      ];
      const anonim = t.anonim();
      const pengguna = t.pengguna();
      for (const p of panggil(anonim)) {
        await expect(p()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      }
      for (const p of panggil(pengguna)) {
        await expect(p()).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
      await expect(t.admin().admin.antrean.ringkasan()).resolves.toBeDefined();
    });
  });

  describe("antrean", () => {
    it("menampilkan Usulan Kajian dengan konteks, skor Konfirmasi dan pengusul", async () => {
      const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
      const pengusul = t.pengguna({ namaTampilan: "Fulan" });
      const kajianId = await usulkanKajian(pengusul, tempat.id, "Tafsir Juz 'Amma", [
        { baru: { nama: "Abdul Somad", gelar: "Ustadz" } },
      ]);
      await t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
      await t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "incorrect" });
      await t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
      const saya = (await pengusul.profil.saya())!;

      const [item, ...lain] = await t.admin().admin.antrean.daftar({ jenis: "kajian" });

      expect(lain).toEqual([]);
      expect(item).toEqual({
        id: kajianId,
        judul: "Tafsir Juz 'Amma",
        subjudul: "Masjid Al Ikhlas",
        rincian: [
          { label: "Jadwal", nilai: "Setiap Rabu · 19:30 WIB" },
          { label: "Pemateri", nilai: "Ust. Abdul Somad (baru)" },
          { label: "Audiens", nilai: "Umum" },
        ],
        tautan: { label: "Lihat Kajian", href: `/kajian/${kajianId}` },
        pengusul: { id: saya.id, namaTampilan: "Fulan", terverifikasi: 0, ditolak: 0 },
        konfirmasi: { benar: 2, tidakSesuai: 1 },
        dibuatPada: "2026-12-15T12:00:00.000Z",
      });
    });

    it("ringkasan memuat setiap jenis beserta jumlah Usulan yang menunggu", async () => {
      const tempat = await tanamTempat(t.db);
      const a = t.pengguna();
      const b = t.pengguna();
      await usulkanKajian(a, tempat.id, "Kajian A", [
        { baru: { nama: "Abdul Somad", gelar: "Ustadz" } },
      ]);
      await usulkanKajian(b, tempat.id, "Kajian B");

      expect(await t.admin().admin.antrean.ringkasan()).toEqual([
        { jenis: "kajian", label: "Kajian", jumlah: 2 },
        { jenis: "tempat", label: "Tempat", jumlah: 0 },
        { jenis: "pemateri", label: "Pemateri", jumlah: 1 },
        { jenis: "perubahan", label: "Perubahan", jumlah: 0 },
        { jenis: "usulan_edit", label: "Usulan Edit", jumlah: 0 },
      ]);
    });
  });

  describe("setujui dan tolak", () => {
    it("Admin menyetujui Usulan Kajian: Terverifikasi, Pemateri barunya ikut", async () => {
      const tempat = await tanamTempat(t.db);
      const pengusul = t.pengguna();
      const kajianId = await usulkanKajian(pengusul, tempat.id, "Kajian Fiqih", [
        { baru: { nama: "Abdul Somad", gelar: "Ustadz" } },
      ]);
      const admin = t.admin();

      expect(
        await admin.admin.antrean.putuskan({ jenis: "kajian", id: kajianId, keputusan: "setujui" }),
      ).toEqual({ status: "verified" });

      const detail = await t.anonim().tempat.detail({ id: tempat.id });
      expect(detail.kajian.map((k) => k.status)).toEqual(["verified"]);
      expect(detail.pemateri.map((p) => p.status)).toEqual(["verified"]);
      expect(await admin.admin.antrean.ringkasan()).toEqual([
        { jenis: "kajian", label: "Kajian", jumlah: 0 },
        { jenis: "tempat", label: "Tempat", jumlah: 0 },
        { jenis: "pemateri", label: "Pemateri", jumlah: 0 },
        { jenis: "perubahan", label: "Perubahan", jumlah: 0 },
        { jenis: "usulan_edit", label: "Usulan Edit", jumlah: 0 },
      ]);
      // Sudah diputuskan: tidak bisa diputuskan lagi.
      await expect(
        admin.admin.antrean.putuskan({ jenis: "kajian", id: kajianId, keputusan: "tolak" }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("Admin menolak Usulan Kajian: hilang dari publik dan dihitung untuk Ditahan", async () => {
      const tempat = await tanamTempat(t.db);
      const pengusul = t.pengguna();
      await usulkanKajian(pengusul, tempat.id, "Kajian Sisa");
      const ditolak = [
        await usulkanKajian(pengusul, tempat.id, "Kajian 1"),
        await usulkanKajian(pengusul, tempat.id, "Kajian 2"),
        await usulkanKajian(pengusul, tempat.id, "Kajian 3"),
      ];
      const admin = t.admin();
      const judul = async () =>
        (await t.anonim().tempat.detail({ id: tempat.id })).kajian.map((k) => k.judul).toSorted();

      await admin.admin.antrean.putuskan({ jenis: "kajian", id: ditolak[0]!, keputusan: "tolak" });
      expect(await judul()).toEqual(["Kajian 2", "Kajian 3", "Kajian Sisa"]);
      const [item] = await admin.admin.antrean.daftar({ jenis: "kajian" });
      expect(item!.pengusul).toMatchObject({ ditolak: 1, terverifikasi: 0 });

      await admin.admin.antrean.putuskan({ jenis: "kajian", id: ditolak[1]!, keputusan: "tolak" });
      await admin.admin.antrean.putuskan({ jenis: "kajian", id: ditolak[2]!, keputusan: "tolak" });
      // Tiga Ditolak: akun Ditahan, Usulan sisanya ikut tersembunyi.
      expect(await judul()).toEqual([]);
      expect((await admin.admin.antrean.daftar({ jenis: "kajian" })).map((i) => i.id)).toEqual([]);
    });

    it("antrean Pemateri menampilkan Kajian-nya dan bisa disetujui", async () => {
      const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
      const pengusul = t.pengguna();
      await usulkanKajian(pengusul, tempat.id, "Kajian Fiqih", [
        { baru: { nama: "Abdul Somad", gelar: "Ustadz", alias: ["UAS"] } },
      ]);
      const admin = t.admin();

      const [item] = await admin.admin.antrean.daftar({ jenis: "pemateri" });
      expect(item).toMatchObject({
        judul: "Ustadz Abdul Somad",
        rincian: [
          { label: "Gender", nilai: "Pria" },
          { label: "Alias", nilai: "UAS" },
          { label: "Kajian", nilai: "Kajian Fiqih · Masjid Al Ikhlas" },
        ],
        tautan: { label: "Lihat profil", href: `/pemateri/${item!.id}` },
        konfirmasi: null,
      });

      await admin.admin.antrean.putuskan({ jenis: "pemateri", id: item!.id, keputusan: "setujui" });
      expect(await t.anonim().pemateri.profil({ id: item!.id })).toMatchObject({
        status: "verified",
      });
      expect(await admin.admin.antrean.daftar({ jenis: "pemateri" })).toEqual([]);
    });

    it("Pemateri yang ditolak Admin hilang dari publik", async () => {
      const tempat = await tanamTempat(t.db);
      const pengusul = t.pengguna();
      const kajianId = await usulkanKajian(pengusul, tempat.id, "Kajian Fiqih", [
        { baru: { nama: "Abdul Somad", gelar: "Ustadz" } },
      ]);
      const admin = t.admin();
      const [item] = await admin.admin.antrean.daftar({ jenis: "pemateri" });

      await admin.admin.antrean.putuskan({ jenis: "pemateri", id: item!.id, keputusan: "tolak" });

      const detail = await t.anonim().tempat.detail({ id: tempat.id });
      expect(detail.pemateri).toEqual([]);
      expect(detail.kajian.map((k) => [k.id, k.pemateri])).toEqual([[kajianId, []]]);
      await expect(t.anonim().pemateri.profil({ id: item!.id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(await t.anonim().pemateri.cari({ q: "Abdul Somad" })).toEqual([]);
      expect((await t.anonim().cari.gabungan({ q: "Abdul Somad" })).pemateri).toEqual([]);
      // Kajian yang disetujui kemudian tidak menghidupkannya lagi.
      await admin.admin.antrean.putuskan({ jenis: "kajian", id: kajianId, keputusan: "setujui" });
      expect((await t.anonim().tempat.detail({ id: tempat.id })).pemateri).toEqual([]);
    });

    it("Usulan yang tidak ada: NOT_FOUND", async () => {
      await expect(
        t.admin().admin.antrean.putuskan({
          jenis: "kajian",
          id: "00000000-0000-4000-8000-000000000000",
          keputusan: "setujui",
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
  });

  describe("Berhenti", () => {
    const RABU = "2026-12-16";
    const DEKAT = { jenis: "koordinat", lat: -6.17, lng: 106.83 } as const;
    const BATAS = { barat: 106.8, selatan: -6.2, timur: 106.85, utara: -6.15 };

    it("Kajian yang ditetapkan Berhenti hilang dari peta dan daftar", async () => {
      const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
      const kajian = await tanamKajian(t.db, {
        tempatId: tempat.id,
        title: "Kajian Tafsir",
        pattern: { kind: "weekly", days: ["wednesday"] },
      });
      const anonim = t.anonim();
      expect((await anonim.tempat.detail({ id: tempat.id })).kajian).toHaveLength(1);

      expect(await t.admin().admin.kajian.berhenti({ id: kajian.id })).toEqual({
        status: "discontinued",
      });

      expect((await anonim.tempat.detail({ id: tempat.id })).kajian).toEqual([]);
      expect((await anonim.peta.tempat({ batas: BATAS, zoom: 15 })).tempat).toMatchObject([
        { nama: "Masjid Al Ikhlas", adaKajian: false },
      ]);
      expect((await anonim.sesi.sekitar({ dari: DEKAT, tanggal: RABU })).sesi).toEqual([]);
      expect((await anonim.cari.gabungan({ q: "Kajian Tafsir" })).kajian).toEqual([]);
      await expect(anonim.bagikan.kajian({ id: kajian.id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("Usulan Kajian juga bisa ditetapkan Berhenti dan keluar dari antrean", async () => {
      const tempat = await tanamTempat(t.db);
      const pengusul = t.pengguna();
      const kajianId = await usulkanKajian(pengusul, tempat.id);
      const admin = t.admin();

      await admin.admin.kajian.berhenti({ id: kajianId });

      expect(await admin.admin.antrean.daftar({ jenis: "kajian" })).toEqual([]);
    });

    it("Kajian yang tidak tampil (Ditolak, sudah Berhenti, tidak ada): NOT_FOUND", async () => {
      const tempat = await tanamTempat(t.db);
      const ditolak = await tanamKajian(t.db, { tempatId: tempat.id, status: "rejected" });
      const berhenti = await tanamKajian(t.db, { tempatId: tempat.id, status: "discontinued" });
      const admin = t.admin();
      for (const id of [ditolak.id, berhenti.id, "00000000-0000-4000-8000-000000000000"]) {
        await expect(admin.admin.kajian.berhenti({ id })).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      }
    });
  });

  describe("akun Ditahan", () => {
    it("daftar akun Ditahan memuat riwayat Usulannya", async () => {
      const { id, admin } = await akunDitahan();

      expect(await admin.admin.ditahan.daftar()).toEqual([
        {
          id,
          namaTampilan: "Spammer",
          dipertahankan: false,
          usulan: { menunggu: 1, terverifikasi: 0, ditolak: 3 },
          fotoDihapus: 0,
          usulanTerbaru: [
            { jenis: "kajian", judul: "Spam 3", status: "rejected" },
            { jenis: "kajian", judul: "Spam 2", status: "rejected" },
            { jenis: "kajian", judul: "Spam 1", status: "rejected" },
            { jenis: "kajian", judul: "Kajian Sisa", status: "proposed" },
          ],
        },
      ]);
    });

    it("memulihkan akun membuat isiannya tampil kembali", async () => {
      const { id, tempat, admin } = await akunDitahan();
      expect(await judulDi(tempat.id)).toEqual([]);

      await admin.admin.ditahan.pulihkan({ penggunaId: id });

      expect(await judulDi(tempat.id)).toEqual(["Kajian Sisa"]);
      expect(await admin.admin.ditahan.daftar()).toEqual([]);
      const [item] = await admin.admin.antrean.daftar({ jenis: "kajian" });
      expect(item).toMatchObject({ judul: "Kajian Sisa", pengusul: { ditolak: 3 } });
    });

    it("Ditolak dari sebelum dipulihkan tidak dihitung lagi untuk Ditahan", async () => {
      const { id, klien, tempat, sisa, admin } = await akunDitahan();
      await admin.admin.ditahan.pulihkan({ penggunaId: id });

      await admin.admin.antrean.putuskan({ jenis: "kajian", id: sisa, keputusan: "tolak" });
      await usulkanKajian(klien, tempat.id, "Kajian Baru");
      expect(await judulDi(tempat.id)).toEqual(["Kajian Baru"]);

      // Dua Ditolak lagi setelah dipulihkan: genap tiga, Ditahan lagi.
      const lagi = await usulkanKajian(klien, tempat.id, "Spam 4");
      await admin.admin.antrean.putuskan({ jenis: "kajian", id: lagi, keputusan: "tolak" });
      expect(await judulDi(tempat.id)).toEqual(["Kajian Baru"]);
      const terakhir = await usulkanKajian(klien, tempat.id, "Spam 5");
      await admin.admin.antrean.putuskan({ jenis: "kajian", id: terakhir, keputusan: "tolak" });
      expect(await judulDi(tempat.id)).toEqual([]);
      expect((await admin.admin.ditahan.daftar()).map((a) => a.id)).toEqual([id]);
    });

    it("Konfirmasi akun yang dipulihkan dihitung lagi", async () => {
      const tempat = await tanamTempat(t.db);
      const pengusul = t.pengguna();
      const kajianId = await usulkanKajian(pengusul, tempat.id);
      const penilai = t.pengguna({ ditahan: true });
      await penilai.konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
      await t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
      await t.pengguna().konfirmasi.beri({ jenis: "lecture", id: kajianId, nilai: "correct" });
      expect((await judulDetail(tempat.id))[0]).toMatchObject({ status: "proposed" });

      const { id } = (await penilai.profil.saya())!;
      await t.admin().admin.ditahan.pulihkan({ penggunaId: id });

      expect((await judulDetail(tempat.id))[0]).toMatchObject({ status: "verified" });
    });

    it("mempertahankan status Ditahan menandai akun sudah ditinjau", async () => {
      const { id, tempat, admin } = await akunDitahan();
      await akunDitahan("Spammer Kedua");

      await admin.admin.ditahan.pertahankan({ penggunaId: id });

      expect(await judulDi(tempat.id)).toEqual([]);
      expect(
        (await admin.admin.ditahan.daftar()).map((a) => [a.namaTampilan, a.dipertahankan]),
      ).toEqual([
        ["Spammer Kedua", false],
        ["Spammer", true],
      ]);
    });

    it("akun yang tidak Ditahan atau tidak ada: NOT_FOUND", async () => {
      const biasa = t.pengguna();
      const { id } = (await biasa.profil.saya())!;
      const admin = t.admin();
      for (const penggunaId of [id, "tidak-ada"]) {
        await expect(admin.admin.ditahan.pulihkan({ penggunaId })).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
        await expect(admin.admin.ditahan.pertahankan({ penggunaId })).rejects.toMatchObject({
          code: "NOT_FOUND",
        });
      }
    });
  });
});
