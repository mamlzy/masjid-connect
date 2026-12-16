import { readFileSync } from "node:fs";

import type { RouterClient } from "@orpc/server";
import { describe, expect, it } from "vitest";

import type { AppRouter } from "../src/router.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

type Klien = RouterClient<AppRouter>;

// Jam test default: Selasa 2026-12-15 19:00 WIB. Kajian contoh di sini setiap Rabu 19:30.
const RABU = "2026-12-16";
const DEKAT_ISTIQLAL = { jenis: "koordinat", lat: -6.17, lng: 106.83 } as const;
const BATAS_JAKARTA = { barat: 106.8, selatan: -6.2, timur: 106.85, utara: -6.15 };

async function usulkanKajian(
  klien: Klien,
  tempatId: string,
  judul: string,
  pemateri: Parameters<Klien["kajian"]["usulkan"]>[0]["pemateri"] = [],
) {
  const hasil = await klien.kajian.usulkan({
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

const judulKajianku = async (klien: Klien) =>
  (await klien.kajianku.pekan({})).hari.flatMap((h) =>
    h.kelompok.flatMap((k) => k.sesi.map((s) => s.kajian.judul)),
  );
/**
 * Semua jalur baca publik harus menyembunyikan data Ditolak dan Usulan akun Ditahan
 * dengan cara yang sama (lihat src/tampil.ts).
 */
describe("tampilan publik", () => {
  const t = useSeam1();

  async function tolak(jenis: "lecture" | "place" | "exception", id: string) {
    for (let i = 0; i < 3; i++) {
      await t.pengguna().konfirmasi.beri({ jenis, id, nilai: "incorrect" });
    }
  }

  /** Pengguna dengan baris di DB, untuk dipakai sebagai pengusul data yang ditanam. */
  async function akun(ditahan = false) {
    const klien = t.pengguna({ ditahan });
    const { id } = (await klien.profil.saya())!;
    return { klien, id };
  }

  const judulSekitar = async () =>
    (await t.anonim().sesi.sekitar({ dari: DEKAT_ISTIQLAL, tanggal: RABU })).sesi.map(
      (s) => s.kajian.judul,
    );
  const pinPeta = async () =>
    (await t.anonim().peta.tempat({ batas: BATAS_JAKARTA, zoom: 15 })).tempat.map((p) => [
      p.nama,
      p.adaKajian,
    ]);

  it("Kajian Ditolak hilang dari semua hasil publik", async () => {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const ustadz = await tanamPemateri(t.db, { name: "Abdullah Hakim", status: "verified" });
    const pengusul = t.pengguna();
    const kajianId = await usulkanKajian(pengusul, tempat.id, "Kajian Riyadhus Shalihin", [
      { id: ustadz.id },
    ]);
    const pengikut = t.pengguna();
    await pengikut.ikuti.tambah({ jenis: "tempat", id: tempat.id });

    // Sebelum Ditolak, Usulan tampil di mana-mana.
    expect(await judulSekitar()).toEqual(["Kajian Riyadhus Shalihin"]);
    expect(await judulKajianku(pengikut)).toEqual(["Kajian Riyadhus Shalihin"]);
    expect(await pinPeta()).toEqual([["Masjid Al Ikhlas", true]]);

    await tolak("lecture", kajianId);

    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    expect(detail.kajian).toEqual([]);
    expect(detail.pemateri).toEqual([]);
    expect(await judulSekitar()).toEqual([]);
    expect(await judulKajianku(pengikut)).toEqual([]);
    expect(await pinPeta()).toEqual([["Masjid Al Ikhlas", false]]);
    expect((await t.anonim().cari.gabungan({ q: "riyadhus shalihin" })).kajian).toEqual([]);
    expect((await t.anonim().pemateri.profil({ id: ustadz.id })).kajian).toEqual([]);
    t.clock.set("2026-12-16T20:00:00+07:00");
    await expect(pengikut.kehadiran.catat({ kajianId, tanggal: RABU })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("Tempat Usulan yang Ditolak hilang dari peta, detail, dan cari", async () => {
    const pengusul = await akun();
    const tempat = await tanamTempat(t.db, {
      name: "Aula Serbaguna Cempaka",
      status: "proposed",
      proposerId: pengusul.id,
    });
    expect(await pinPeta()).toEqual([["Aula Serbaguna Cempaka", false]]);

    await tolak("place", tempat.id);

    expect(await pinPeta()).toEqual([]);
    await expect(t.anonim().tempat.detail({ id: tempat.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect((await t.anonim().cari.gabungan({ q: "aula cempaka" })).tempat).toEqual([]);
  });

  it("Perubahan yang Ditolak berhenti memengaruhi Sesi", async () => {
    const pengusul = await akun();
    const tempat = await tanamTempat(t.db);
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      pattern: { kind: "weekly", days: ["wednesday"] },
    });
    const libur = await tanamPerubahan(t.db, {
      lectureId: kajian.id,
      occurrenceDate: RABU,
      kind: "cancelled",
      proposerId: pengusul.id,
    });
    const sesiRabu = async () =>
      (await t.anonim().tempat.detail({ id: tempat.id })).kajian[0]!.sesi[0]!;
    expect((await sesiRabu()).libur).toBe(true);

    await tolak("exception", libur.id);

    expect(await sesiRabu()).toMatchObject({ libur: false, perubahan: [] });
  });

  it("Usulan dan unggahan akun Ditahan tidak tampil, data Terverifikasinya tetap", async () => {
    const spam = await akun(true);
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const tempatLain = await tanamTempat(t.db, {
      name: "Musholla Al Falah",
      location: { x: 106.84, y: -6.18 },
    });
    const aula = await tanamTempat(t.db, {
      name: "Aula Spam Cempaka",
      status: "proposed",
      proposerId: spam.id,
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Kajian Tafsir Terverifikasi",
      pattern: { kind: "weekly", days: ["wednesday"] },
      proposerId: spam.id,
    });
    await usulkanKajian(spam.klien, tempat.id, "Kajian Spam Pertama", [
      { baru: { nama: "Pemateri Palsu Sekali", gelar: "Ustadz" } },
    ]);
    await usulkanKajian(spam.klien, tempatLain.id, "Kajian Spam Kedua");
    const pengikut = t.pengguna();
    await pengikut.ikuti.tambah({ jenis: "tempat", id: tempat.id });
    await pengikut.ikuti.tambah({ jenis: "tempat", id: tempatLain.id });

    expect(await pinPeta()).toEqual(
      expect.arrayContaining([
        ["Masjid Al Ikhlas", true],
        ["Musholla Al Falah", false],
      ]),
    );
    expect(await pinPeta()).toHaveLength(2);
    await expect(t.anonim().tempat.detail({ id: aula.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(pengikut.ikuti.tambah({ jenis: "tempat", id: aula.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    expect(detail.kajian.map((k) => k.judul)).toEqual(["Kajian Tafsir Terverifikasi"]);
    expect(detail.pemateri).toEqual([]);
    expect(await judulSekitar()).toEqual(["Kajian Tafsir Terverifikasi"]);
    expect(await judulKajianku(pengikut)).toEqual(["Kajian Tafsir Terverifikasi"]);
    const cari = await t.anonim().cari.gabungan({ q: "spam" });
    expect([...cari.tempat, ...cari.kajian, ...cari.pemateri]).toEqual([]);
    expect(await t.anonim().pemateri.cari({ q: "pemateri palsu" })).toEqual([]);

    const berkas = new File(
      [readFileSync(new URL("./fixtures/foto/kecil.webp", import.meta.url))],
      "f.webp",
    );
    await spam.klien.foto.unggah({ tempatId: tempat.id, berkas });
    expect((await t.anonim().foto.tempat({ tempatId: tempat.id })).jamaah).toEqual([]);
  });

  it("Usulan Pemateri akun Ditahan tidak tampil di Kajian milik orang lain", async () => {
    const tempat = await tanamTempat(t.db, { name: "Masjid Al Ikhlas" });
    const spam = await akun(true);
    const palsu = await tanamPemateri(t.db, { name: "Pemateri Palsu", proposerId: spam.id });
    const asli = await tanamPemateri(t.db, { name: "Abdullah Hakim", status: "verified" });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Kajian Jujur",
      pattern: { kind: "weekly", days: ["wednesday"] },
      pemateri: [palsu.id, asli.id],
    });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    expect(detail.pemateri.map((p) => p.nama)).toEqual(["Abdullah Hakim"]);
    expect(detail.kajian.flatMap((k) => k.pemateri.map((p) => p.nama))).toEqual(["Abdullah Hakim"]);
    const sekitar = await t.anonim().sesi.sekitar({ dari: DEKAT_ISTIQLAL, tanggal: RABU });
    expect(sekitar.sesi.flatMap((s) => s.sesi.pemateri.map((p) => p.nama))).toEqual([
      "Abdullah Hakim",
    ]);
    const cari = await t.anonim().cari.gabungan({ q: "Kajian Jujur" });
    expect(cari.kajian.flatMap((k) => k.pemateri.map((p) => p.nama))).toEqual(["Abdullah Hakim"]);
  });
});
