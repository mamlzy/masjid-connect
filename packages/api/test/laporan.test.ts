import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamTempat } from "./support/tanam.ts";

const berkas = () =>
  new File([readFileSync(new URL("./fixtures/foto/kecil.webp", import.meta.url))], "f.webp", {
    type: "image/webp",
  });

describe("foto.laporkan", () => {
  const t = useSeam1();

  async function siapkanFoto() {
    const tempat = await tanamTempat(t.db, { nama: "Masjid Nurul Iman" });
    const pengunggah = t.pengguna({ namaTampilan: "Pengunggah" });
    const foto = await pengunggah.foto.unggah({ tempatId: tempat.id, berkas: berkas() });
    return { tempat, pengunggah, foto };
  }

  it("menyimpan Laporan untuk ditinjau Admin", async () => {
    const { tempat, foto } = await siapkanFoto();
    const pelapor = t.pengguna({ namaTampilan: "Pelapor" });

    await pelapor.foto.laporkan({ fotoId: foto.id, alasan: "spam", catatan: "Iklan" });
    t.clock.advance(60_000);
    await t.pengguna({ namaTampilan: "Pelapor Dua" }).foto.laporkan({
      fotoId: foto.id,
      alasan: "tidak_pantas",
    });

    const antrean = await t.admin().admin.laporan.daftar();
    expect(antrean).toEqual([
      {
        foto: expect.objectContaining({
          id: foto.id,
          url: foto.url,
          tempat: { id: tempat.id, nama: "Masjid Nurul Iman" },
          pengunggah: expect.objectContaining({ namaTampilan: "Pengunggah" }),
        }),
        laporan: [
          expect.objectContaining({
            alasan: "spam",
            catatan: "Iklan",
            pelapor: expect.objectContaining({ namaTampilan: "Pelapor" }),
          }),
          expect.objectContaining({
            alasan: "tidak_pantas",
            catatan: null,
            pelapor: expect.objectContaining({ namaTampilan: "Pelapor Dua" }),
          }),
        ],
      },
    ]);
  });

  it("satu Pengguna hanya bisa melaporkan satu foto sekali", async () => {
    const { tempat, foto } = await siapkanFoto();
    const pelapor = t.pengguna();
    await pelapor.foto.laporkan({ fotoId: foto.id, alasan: "spam" });

    await expect(
      pelapor.foto.laporkan({ fotoId: foto.id, alasan: "tidak_pantas" }),
    ).rejects.toMatchObject({ code: "CONFLICT", message: "Kamu sudah melaporkan foto ini" });

    const [item] = await t.admin().admin.laporan.daftar();
    expect(item!.laporan).toHaveLength(1);
    // Tombol Laporkan bisa menandai foto yang sudah dilaporkan.
    const galeri = await pelapor.foto.tempat({ tempatId: tempat.id });
    expect(galeri.jamaah[0]).toMatchObject({ dilaporkanSaya: true });
    expect((await t.anonim().foto.tempat({ tempatId: tempat.id })).jamaah[0]).toMatchObject({
      dilaporkanSaya: false,
    });
  });

  it("tidak bisa melaporkan foto sendiri, foto yang tidak tampil, atau tanpa login", async () => {
    const { pengunggah, foto } = await siapkanFoto();
    const tempat = await tanamTempat(t.db, { nama: "Lain", lokasi: { x: 107, y: -6.9 } });
    const fotoDitahan = await t
      .pengguna({ ditahan: true })
      .foto.unggah({ tempatId: tempat.id, berkas: berkas() });

    await expect(
      pengunggah.foto.laporkan({ fotoId: foto.id, alasan: "spam" }),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Kamu tidak bisa melaporkan fotomu sendiri",
    });
    await expect(
      t.pengguna().foto.laporkan({ fotoId: fotoDitahan.id, alasan: "spam" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      t.anonim().foto.laporkan({ fotoId: foto.id, alasan: "spam" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(await t.admin().admin.laporan.daftar()).toEqual([]);
  });

  it("antrean Laporan khusus Admin", async () => {
    await expect(t.pengguna().admin.laporan.daftar()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("admin.laporan: hapus dan abaikan", () => {
  const t = useSeam1();

  async function fotoDilaporkan(pengunggah = t.pengguna({ namaTampilan: "Pengunggah" })) {
    const tempat = await tanamTempat(t.db, { nama: "Masjid Nurul Iman" });
    const foto = await pengunggah.foto.unggah({ tempatId: tempat.id, berkas: berkas() });
    await t.pengguna().foto.laporkan({ fotoId: foto.id, alasan: "spam" });
    return { tempat, foto, pengunggah };
  }

  it("menghapus foto: langsung hilang dari publik, berkasnya dibuang, Laporannya selesai", async () => {
    const { tempat, foto } = await fotoDilaporkan();
    expect(t.photoStorage.files.size).toBe(1);

    await t.admin().admin.laporan.hapus({ fotoId: foto.id });

    expect((await t.anonim().foto.tempat({ tempatId: tempat.id })).jamaah).toEqual([]);
    expect(t.photoStorage.files.size).toBe(0);
    expect(await t.admin().admin.laporan.daftar()).toEqual([]);
    await expect(t.admin().admin.laporan.hapus({ fotoId: foto.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("mengabaikan Laporan: foto tetap tampil dan keluar dari antrean", async () => {
    const { tempat, foto } = await fotoDilaporkan();

    await t.admin().admin.laporan.abaikan({ fotoId: foto.id });

    expect(await t.admin().admin.laporan.daftar()).toEqual([]);
    expect((await t.anonim().foto.tempat({ tempatId: tempat.id })).jamaah).toHaveLength(1);
    expect(t.photoStorage.files.size).toBe(1);
    await expect(t.admin().admin.laporan.abaikan({ fotoId: foto.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("hapus dan abaikan khusus Admin", async () => {
    const { foto } = await fotoDilaporkan();
    const biasa = t.pengguna();
    await expect(biasa.admin.laporan.hapus({ fotoId: foto.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(biasa.admin.laporan.abaikan({ fotoId: foto.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});

describe("Ditahan karena foto dihapus Admin", () => {
  const t = useSeam1();

  /** Pengunggah dengan `n` foto yang semuanya sudah dilaporkan. */
  async function pengunggahDenganFoto(n: number) {
    const tempat = await tanamTempat(t.db, { nama: "Masjid Nurul Iman" });
    const id = "pengunggah-foto";
    const pengunggah = t.pengguna({ id, namaTampilan: "Pengunggah" });
    const pelapor = t.pengguna();
    const foto = [];
    for (let i = 0; i < n; i++) {
      const f = await pengunggah.foto.unggah({ tempatId: tempat.id, berkas: berkas() });
      await pelapor.foto.laporkan({ fotoId: f.id, alasan: "spam" });
      foto.push(f);
    }
    const galeri = async () =>
      (await t.anonim().foto.tempat({ tempatId: tempat.id })).jamaah.map((f) => f.id);
    const ditahan = async () =>
      (await t.admin().admin.ditahan.daftar()).some((a) => a.id === id);
    return { id, foto, galeri, ditahan };
  }

  it("akun dengan dua foto dihapus Admin menjadi Ditahan dan foto lainnya ikut tersembunyi", async () => {
    const { foto, galeri, ditahan } = await pengunggahDenganFoto(3);
    const admin = t.admin();

    await admin.admin.laporan.hapus({ fotoId: foto[0]!.id });
    expect(await ditahan()).toBe(false);
    expect(await galeri()).toHaveLength(2);

    await admin.admin.laporan.hapus({ fotoId: foto[1]!.id });
    expect(await ditahan()).toBe(true);
    expect(await galeri()).toEqual([]);
    // Admin melihat alasannya saat meninjau akun.
    expect(await admin.admin.ditahan.daftar()).toEqual([
      expect.objectContaining({ namaTampilan: "Pengunggah", fotoDihapus: 2 }),
    ]);
  });

  it("foto yang dihapus sebelum akun dipulihkan tidak dihitung lagi", async () => {
    const { id, foto, galeri, ditahan } = await pengunggahDenganFoto(5);
    const admin = t.admin();
    await admin.admin.laporan.hapus({ fotoId: foto[0]!.id });
    await admin.admin.laporan.hapus({ fotoId: foto[1]!.id });
    await admin.admin.ditahan.pulihkan({ penggunaId: id });
    expect(await galeri()).toHaveLength(3);

    await admin.admin.laporan.hapus({ fotoId: foto[2]!.id });
    expect(await ditahan()).toBe(false);
    await admin.admin.laporan.hapus({ fotoId: foto[3]!.id });
    expect(await ditahan()).toBe(true);
  });

  it("mengabaikan Laporan tidak dihitung", async () => {
    const { foto, ditahan } = await pengunggahDenganFoto(2);
    const admin = t.admin();
    await admin.admin.laporan.abaikan({ fotoId: foto[0]!.id });
    await admin.admin.laporan.hapus({ fotoId: foto[1]!.id });
    expect(await ditahan()).toBe(false);
  });
});
