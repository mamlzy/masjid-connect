import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamTempat } from "./support/tanam.ts";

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
    const [[kunci, simpanan]] = [...t.photoStorage.files];
    expect(simpanan.contentType).toBe("image/webp");
    expect(foto.url).toBe(t.photoStorage.publicUrl(kunci!));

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
