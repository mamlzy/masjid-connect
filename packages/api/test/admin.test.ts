import type { RouterClient } from "@orpc/server";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamTempat } from "./support/tanam.ts";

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
    pola: { jenis: "mingguan", hari: ["rabu"] },
    waktu: { jenis: "jam", jam: "19:30" },
    pemateri,
    bukanDuplikat: true,
  });
  if (hasil.hasil !== "dibuat") throw new Error("duplikat");
  return hasil.kajian.id;
}

describe("panel Admin", () => {
  const t = useSeam1();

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
      const tempat = await tanamTempat(t.db, { nama: "Masjid Al Ikhlas" });
      const pengusul = t.pengguna({ namaTampilan: "Fulan" });
      const kajianId = await usulkanKajian(pengusul, tempat.id, "Tafsir Juz 'Amma", [
        { baru: { nama: "Abdul Somad", gelar: "Ustadz" } },
      ]);
      await t.pengguna().konfirmasi.beri({ jenis: "kajian", id: kajianId, nilai: "benar" });
      await t.pengguna().konfirmasi.beri({ jenis: "kajian", id: kajianId, nilai: "tidak_sesuai" });
      await t.pengguna().konfirmasi.beri({ jenis: "kajian", id: kajianId, nilai: "benar" });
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
        { jenis: "pemateri", label: "Pemateri", jumlah: 1 },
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
      ).toEqual({ status: "terverifikasi" });

      const detail = await t.anonim().tempat.detail({ id: tempat.id });
      expect(detail.kajian.map((k) => k.status)).toEqual(["terverifikasi"]);
      expect(detail.pemateri.map((p) => p.status)).toEqual(["terverifikasi"]);
      expect(await admin.admin.antrean.ringkasan()).toEqual([
        { jenis: "kajian", label: "Kajian", jumlah: 0 },
        { jenis: "pemateri", label: "Pemateri", jumlah: 0 },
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
      const tempat = await tanamTempat(t.db, { nama: "Masjid Al Ikhlas" });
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
        status: "terverifikasi",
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
});
