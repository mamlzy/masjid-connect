import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamPemateri } from "./support/tanam.ts";

const fixture = (nama: string, type = "image/webp") =>
  new File([readFileSync(new URL(`./fixtures/foto/${nama}`, import.meta.url))], nama, { type });
const berkas = () => fixture("kecil.webp");

describe("foto Pemateri", () => {
  const t = useSeam1();

  const fotoProfil = async (id: string) => (await t.anonim().pemateri.profil({ id })).foto;

  it("foto usulan Pengguna masuk antrean dan baru tampil setelah disetujui Admin", async () => {
    const p = await tanamPemateri(t.db, { nama: "Adi Hidayat", status: "terverifikasi" });

    const usulan = await t
      .pengguna({ namaTampilan: "Fotografer" })
      .foto.usulkanPemateri({ pemateriId: p.id, berkas: berkas() });
    expect(usulan).toEqual({ id: expect.any(String), status: "menunggu" });
    expect(await fotoProfil(p.id)).toBeNull();

    const admin = t.admin();
    const antrean = await admin.admin.fotoPemateri.daftar();
    expect(antrean).toEqual([
      expect.objectContaining({
        id: usulan.id,
        url: expect.stringMatching(/^https:\/\/foto\.test\//),
        pemateri: expect.objectContaining({ id: p.id, nama: "Adi Hidayat", fotoSekarang: null }),
        pengunggah: expect.objectContaining({ namaTampilan: "Fotografer" }),
      }),
    ]);

    await admin.admin.fotoPemateri.putuskan({ id: usulan.id, keputusan: "setujui" });

    expect(await fotoProfil(p.id)).toBe(antrean[0]!.url);
    expect(await admin.admin.fotoPemateri.daftar()).toEqual([]);
    await expect(
      admin.admin.fotoPemateri.putuskan({ id: usulan.id, keputusan: "tolak" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("foto yang ditolak tidak tampil dan berkasnya dibuang", async () => {
    const p = await tanamPemateri(t.db);
    const { id } = await t.pengguna().foto.usulkanPemateri({ pemateriId: p.id, berkas: berkas() });
    expect(t.photoStorage.files.size).toBe(1);

    await t.admin().admin.fotoPemateri.putuskan({ id, keputusan: "tolak" });

    expect(await fotoProfil(p.id)).toBeNull();
    expect(t.photoStorage.files.size).toBe(0);
    expect(await t.admin().admin.fotoPemateri.daftar()).toEqual([]);
  });

  it("foto yang disetujui belakangan menggantikan foto sebelumnya", async () => {
    const p = await tanamPemateri(t.db);
    const admin = t.admin();
    const lama = await t.pengguna().foto.usulkanPemateri({ pemateriId: p.id, berkas: berkas() });
    const baru = await t.pengguna().foto.usulkanPemateri({ pemateriId: p.id, berkas: berkas() });
    await admin.admin.fotoPemateri.putuskan({ id: lama.id, keputusan: "setujui" });
    const urlLama = await fotoProfil(p.id);

    const [menunggu] = await admin.admin.fotoPemateri.daftar();
    expect(menunggu).toMatchObject({ id: baru.id, pemateri: { fotoSekarang: urlLama } });
    t.clock.advance(60_000);
    await admin.admin.fotoPemateri.putuskan({ id: baru.id, keputusan: "setujui" });

    expect(await fotoProfil(p.id)).toBe(menunggu!.url);
  });

  it("satu foto menunggu per Pengguna per Pemateri", async () => {
    const p = await tanamPemateri(t.db);
    const pengguna = t.pengguna();
    await pengguna.foto.usulkanPemateri({ pemateriId: p.id, berkas: berkas() });

    await expect(
      pengguna.foto.usulkanPemateri({ pemateriId: p.id, berkas: berkas() }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Fotomu untuk Pemateri ini masih menunggu persetujuan Admin",
    });
    expect(t.photoStorage.files.size).toBe(1);
  });

  it("menolak Pemateri yang tidak ada atau sudah digabung, berkas bukan WebP, dan anonim", async () => {
    const tujuan = await tanamPemateri(t.db, { nama: "Adi Hidayat" });
    const digabung = await tanamPemateri(t.db, { nama: "UAH", digabungKe: tujuan.id });
    for (const pemateriId of [crypto.randomUUID(), digabung.id]) {
      await expect(
        t.pengguna().foto.usulkanPemateri({ pemateriId, berkas: berkas() }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
    await expect(
      t.pengguna().foto.usulkanPemateri({
        pemateriId: tujuan.id,
        berkas: fixture("foto.jpg", "image/webp"),
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Foto harus berformat WebP" });
    await expect(
      t.anonim().foto.usulkanPemateri({ pemateriId: tujuan.id, berkas: berkas() }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(t.photoStorage.files.size).toBe(0);
  });

  it("antrean foto Pemateri khusus Admin", async () => {
    const biasa = t.pengguna();
    await expect(biasa.admin.fotoPemateri.daftar()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      biasa.admin.fotoPemateri.putuskan({ id: crypto.randomUUID(), keputusan: "setujui" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
