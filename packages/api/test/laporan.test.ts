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
