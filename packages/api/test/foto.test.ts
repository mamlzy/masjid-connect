import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamTempat } from "./support/tanam.ts";

const fixture = (nama: string) => readFileSync(new URL(`./fixtures/foto/${nama}`, import.meta.url));

const teks = (b: Uint8Array) => Buffer.from(b).toString("latin1");

/** Berkas seperti yang dikirim browser setelah dikompres di klien. */
const berkas = (nama = "kecil.webp", type = "image/webp") =>
  new File([fixture(nama)], nama, { type });

describe("foto.unggah", () => {
  const t = useSeam1();

  it("menyimpan Foto Jamaah lewat PhotoStorage dan menampilkannya di tab Foto Jamaah", async () => {
    const tempat = await tanamTempat(t.db);
    const saya = t.pengguna({ namaTampilan: "Fulan" });

    const foto = await saya.foto.unggah({ tempatId: tempat.id, berkas: berkas() });

    expect(t.photoStorage.files.size).toBe(1);
    const [kunci, simpanan] = [...t.photoStorage.files][0]!;
    expect(simpanan.contentType).toBe("image/webp");
    expect(foto.url).toBe(t.photoStorage.publicUrl(kunci));

    const galeri = await t.anonim().foto.tempat({ tempatId: tempat.id });
    expect(galeri.jamaah).toEqual([
      expect.objectContaining({
        id: foto.id,
        url: foto.url,
        lebar: 16,
        tinggi: 12,
        kajian: null,
        pengunggah: expect.objectContaining({ namaTampilan: "Fulan" }),
      }),
    ]);
    expect(galeri.arsip).toEqual([]);
  });

  it("bisa dikaitkan ke Kajian di Tempat itu", async () => {
    const tempat = await tanamTempat(t.db);
    const lain = await tanamTempat(t.db, { name: "Masjid Lain", location: { x: 106.9, y: -6.2 } });
    const kajian = await tanamKajian(t.db, { tempatId: tempat.id, title: "Tafsir Juz 'Amma" });
    const kajianLain = await tanamKajian(t.db, { tempatId: lain.id });
    const saya = t.pengguna();

    const foto = await saya.foto.unggah({
      tempatId: tempat.id,
      kajianId: kajian.id,
      berkas: berkas(),
    });
    expect(foto.kajian).toEqual({ id: kajian.id, judul: "Tafsir Juz 'Amma" });
    const galeri = await t.anonim().foto.tempat({ tempatId: tempat.id });
    expect(galeri.jamaah[0]!.kajian).toEqual({ id: kajian.id, judul: "Tafsir Juz 'Amma" });

    await expect(
      saya.foto.unggah({ tempatId: tempat.id, kajianId: kajianLain.id, berkas: berkas() }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Kajian ini tidak ada di Tempat ini" });
    expect(t.photoStorage.files.size).toBe(1);
  });

  it("foto dari akun Ditahan tidak tampil publik sampai Admin memulihkannya", async () => {
    const tempat = await tanamTempat(t.db);
    const ditahan = t.pengguna({ id: "akun-ditahan", ditahan: true });
    await t.pengguna().foto.unggah({ tempatId: tempat.id, berkas: berkas() });

    const foto = await ditahan.foto.unggah({ tempatId: tempat.id, berkas: berkas() });
    expect(foto.id).toBeDefined();

    const sebelum = await t.anonim().foto.tempat({ tempatId: tempat.id });
    expect(sebelum.jamaah.map((f) => f.id)).not.toContain(foto.id);
    expect(sebelum.jamaah).toHaveLength(1);
    // Pemiliknya pun melihat tampilan publik yang sama.
    expect((await ditahan.foto.tempat({ tempatId: tempat.id })).jamaah).toHaveLength(1);

    await t.admin().admin.ditahan.pulihkan({ penggunaId: "akun-ditahan" });
    const sesudah = await t.anonim().foto.tempat({ tempatId: tempat.id });
    expect(sesudah.jamaah.map((f) => f.id)).toContain(foto.id);
  });

  it("butuh login, dan hanya untuk Tempat yang tampil", async () => {
    const tempat = await tanamTempat(t.db);
    const ditolak = await tanamTempat(t.db, { status: "rejected" });

    await expect(
      t.anonim().foto.unggah({ tempatId: tempat.id, berkas: berkas() }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      t.pengguna().foto.unggah({ tempatId: ditolak.id, berkas: berkas() }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(t.anonim().foto.tempat({ tempatId: ditolak.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(t.photoStorage.files.size).toBe(0);
  });

  it("membuang EXIF (termasuk lokasi GPS) dan XMP sebelum menyimpan", async () => {
    const tempat = await tanamTempat(t.db);
    const asli = fixture("exif-gps.webp");
    // Fixture memang membawa metadata kamera dan lokasi.
    expect(teks(asli)).toContain("KameraContoh");
    expect(teks(asli)).toContain("GPSLatitude");

    const foto = await t
      .pengguna()
      .foto.unggah({ tempatId: tempat.id, berkas: berkas("exif-gps.webp") });

    const [simpanan] = [...t.photoStorage.files.values()];
    const disimpan = teks(simpanan!.body);
    expect(disimpan.slice(0, 4)).toBe("RIFF");
    expect(disimpan.slice(8, 12)).toBe("WEBP");
    for (const jejak of ["EXIF", "XMP ", "KameraContoh", "GPSLatitude", "Exif"]) {
      expect(disimpan).not.toContain(jejak);
    }
    expect(simpanan!.body.length).toBeLessThan(asli.length);
    expect(foto).toMatchObject({ lebar: 16, tinggi: 12 });
  });

  it("membatasi 5 foto per hari per akun, menurut jam konteks", async () => {
    const tempat = await tanamTempat(t.db);
    const saya = t.pengguna();
    const unggah = () => saya.foto.unggah({ tempatId: tempat.id, berkas: berkas() });

    expect(await saya.foto.jatah()).toEqual({ batas: 5, terpakai: 0, sisa: 5 });
    for (let i = 0; i < 5; i++) {
      await unggah();
      t.clock.advance(60 * 60_000);
    }
    expect(await saya.foto.jatah()).toEqual({ batas: 5, terpakai: 5, sisa: 0 });
    await expect(unggah()).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Batas 5 foto per hari sudah tercapai. Coba lagi besok.",
    });
    expect(t.photoStorage.files.size).toBe(5);

    // Akun lain punya jatahnya sendiri.
    await t.pengguna().foto.unggah({ tempatId: tempat.id, berkas: berkas() });

    // 24 jam setelah foto pertama, jatahnya terbuka satu.
    t.clock.set(new Date(new Date("2026-12-16T19:00:00+07:00").getTime() + 1));
    expect(await saya.foto.jatah()).toMatchObject({ terpakai: 4, sisa: 1 });
    await unggah();
    await expect(unggah()).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("menolak berkas yang bukan WebP, walau tipe yang dikirim klien image/webp", async () => {
    const tempat = await tanamTempat(t.db);
    const saya = t.pengguna();

    for (const b of [berkas("foto.jpg", "image/webp"), berkas("foto.jpg", "image/jpeg")]) {
      await expect(saya.foto.unggah({ tempatId: tempat.id, berkas: b })).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Foto harus berformat WebP",
      });
    }
    expect(t.photoStorage.files.size).toBe(0);
  });

  it("menolak foto yang belum dikompres: berkas terlalu besar atau sisi terlalu panjang", async () => {
    const tempat = await tanamTempat(t.db);
    const saya = t.pengguna();

    const lebar = berkas("terlalu-lebar.webp");
    await expect(saya.foto.unggah({ tempatId: tempat.id, berkas: lebar })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Foto terlalu besar. Sisi terpanjang maksimal 2000 px.",
    });

    // WebP sah yang diberi isi tambahan sampai lewat 1 MB.
    const besar = new File([fixture("kecil.webp"), new Uint8Array(1_100_000)], "besar.webp", {
      type: "image/webp",
    });
    await expect(saya.foto.unggah({ tempatId: tempat.id, berkas: besar })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Foto terlalu besar. Ukuran maksimal 1 MB.",
    });
    expect(t.photoStorage.files.size).toBe(0);
  });
});
