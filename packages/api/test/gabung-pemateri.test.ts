import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPemateri, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

const berkas = () =>
  new File([readFileSync(new URL("./fixtures/foto/kecil.webp", import.meta.url))], "kecil.webp", {
    type: "image/webp",
  });

describe("admin.pemateri.gabung", () => {
  const t = useSeam1();

  async function dobel() {
    const tujuan = await tanamPemateri(t.db, {
      name: "Adi Hidayat",
      honorific: "Ustadz",
      aliases: ["Adi Hidayat Lc"],
      status: "verified",
    });
    const sumber = await tanamPemateri(t.db, {
      name: "UAH",
      honorific: "Ustadz",
      aliases: ["Ustadz Adi"],
      links: ["https://www.youtube.com/@AdiHidayatOfficial"],
    });
    const tempat = await tanamTempat(t.db, { name: "Masjid Istiqlal" });
    const kajian = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Tafsir Al-Qur'an",
      pattern: { kind: "weekly", days: ["thursday"] },
      pemateri: [sumber.id],
    });
    return { tujuan, sumber, tempat, kajian };
  }

  it("memindahkan Kajian, alias, dan link ke Pemateri tujuan", async () => {
    const { tujuan, sumber, kajian } = await dobel();

    await t.admin().admin.pemateri.gabung({ sumberId: sumber.id, tujuanId: tujuan.id });

    const profil = await t.anonim().pemateri.profil({ id: tujuan.id });
    expect(profil.kajian.map((k) => k.id)).toEqual([kajian.id]);
    expect(profil.alias).toEqual(["Adi Hidayat Lc", "UAH", "Ustadz Adi"]);
    expect(profil.link).toEqual(["https://www.youtube.com/@AdiHidayatOfficial"]);
  });

  it("profil Pemateri lama memberi profil tujuan, supaya link lama tetap berfungsi", async () => {
    const { tujuan, sumber, kajian } = await dobel();

    await t.admin().admin.pemateri.gabung({ sumberId: sumber.id, tujuanId: tujuan.id });

    const profil = await t.anonim().pemateri.profil({ id: sumber.id });
    expect(profil.id).toBe(tujuan.id);
    expect(profil.kajian.map((k) => k.id)).toEqual([kajian.id]);
  });

  it("mengikuti Pemateri lama setelah digabung berarti mengikuti tujuannya", async () => {
    const { tujuan, sumber } = await dobel();
    const aisyah = t.pengguna();

    await t.admin().admin.pemateri.gabung({ sumberId: sumber.id, tujuanId: tujuan.id });

    expect(await aisyah.ikuti.tambah({ jenis: "pemateri", id: sumber.id })).toEqual({
      diikuti: true,
      jumlahPengikut: 1,
    });
    expect((await aisyah.ikuti.daftar()).pemateri.map((p) => p.id)).toEqual([tujuan.id]);

    expect(await aisyah.ikuti.hapus({ jenis: "pemateri", id: sumber.id })).toEqual({
      diikuti: false,
      jumlahPengikut: 0,
    });
    expect((await aisyah.ikuti.daftar()).pemateri).toEqual([]);
  });

  it("Pemateri sumber hilang dari pencarian, dan namanya tetap menemukan tujuan lewat alias", async () => {
    const { tujuan, sumber } = await dobel();

    await t.admin().admin.pemateri.gabung({ sumberId: sumber.id, tujuanId: tujuan.id });

    const hasil = await t.anonim().cari.gabungan({ q: "UAH" });
    expect(hasil.pemateri.map((p) => p.id)).toEqual([tujuan.id]);
    expect((await t.anonim().pemateri.cari({ q: "UAH" })).map((p) => p.id)).toEqual([tujuan.id]);
  });

  it("memindahkan pengikut tanpa menggandakan yang sudah mengikuti keduanya", async () => {
    const { tujuan, sumber } = await dobel();
    const aisyah = t.pengguna();
    const budi = t.pengguna();
    await aisyah.ikuti.tambah({ jenis: "pemateri", id: sumber.id });
    await budi.ikuti.tambah({ jenis: "pemateri", id: sumber.id });
    await budi.ikuti.tambah({ jenis: "pemateri", id: tujuan.id });

    await t.admin().admin.pemateri.gabung({ sumberId: sumber.id, tujuanId: tujuan.id });

    expect((await aisyah.ikuti.daftar()).pemateri.map((p) => p.id)).toEqual([tujuan.id]);
    expect((await budi.ikuti.daftar()).pemateri.map((p) => p.id)).toEqual([tujuan.id]);
    // Status Ikuti tujuan: dua pengikut.
    expect(await aisyah.ikuti.tambah({ jenis: "pemateri", id: tujuan.id })).toEqual({
      diikuti: true,
      jumlahPengikut: 2,
    });
  });

  it("Kajian yang diisi keduanya menyebut tujuan sekali, dan Perubahan ganti Pemateri ikut pindah", async () => {
    const { tujuan, sumber, tempat } = await dobel();
    const bersama = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Tabligh Akbar",
      pattern: { kind: "one_off", date: "2026-12-19" },
      pemateri: [tujuan.id, sumber.id],
    });
    const lain = await tanamPemateri(t.db, { name: "Budi" });
    const rutin = await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Fiqih",
      pattern: { kind: "weekly", days: ["wednesday"] },
      pemateri: [lain.id],
    });
    await tanamPerubahan(t.db, {
      lectureId: rutin.id,
      occurrenceDate: "2026-12-16",
      kind: "speaker_changed",
      speakerIds: [sumber.id],
      status: "verified",
    });

    await t.admin().admin.pemateri.gabung({ sumberId: sumber.id, tujuanId: tujuan.id });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    const pemateriDi = (id: string) =>
      detail.kajian.find((k) => k.id === id)!.sesi[0]!.pemateri.map((p) => p.nama);
    expect(pemateriDi(bersama.id)).toEqual(["Adi Hidayat"]);
    expect(pemateriDi(rutin.id)).toEqual(["Adi Hidayat"]);
    expect(detail.pemateri.map((p) => p.nama).toSorted()).toEqual(["Adi Hidayat", "Budi"]);
  });

  it("tujuan ikut Terverifikasi bila sumbernya Terverifikasi", async () => {
    const tujuan = await tanamPemateri(t.db, { name: "Adi Hidayat", status: "proposed" });
    const sumber = await tanamPemateri(t.db, { name: "UAH", status: "verified" });

    await t.admin().admin.pemateri.gabung({ sumberId: sumber.id, tujuanId: tujuan.id });

    expect((await t.anonim().pemateri.profil({ id: tujuan.id })).status).toBe("verified");
  });

  it("Pemateri yang dulu digabung ke sumber kini menunjuk tujuan", async () => {
    const { tujuan, sumber, tempat } = await dobel();
    const lama = await tanamPemateri(t.db, { name: "Ust Adi", mergedIntoId: sumber.id });

    await t.admin().admin.pemateri.gabung({ sumberId: sumber.id, tujuanId: tujuan.id });

    // Form Usulan yang masih memegang id lama tetap sampai ke tujuan.
    const hasil = await t.pengguna().kajian.usulkan({
      tempatId: tempat.id,
      judul: "Kajian Subuh",
      pola: { kind: "weekly", days: ["monday"] },
      waktu: { kind: "after_prayer", prayer: "fajr" },
      pemateri: [{ id: lama.id }],
    });
    expect(hasil.hasil).toBe("dibuat");
    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    const subuh = detail.kajian.find((k) => k.judul === "Kajian Subuh")!;
    expect(subuh.pemateri.map((p) => p.id)).toEqual([tujuan.id]);
  });

  it("foto menunggu dari Pengguna yang sama di kedua Pemateri: yang di sumber ditolak, yang di tujuan tetap menunggu", async () => {
    const { tujuan, sumber } = await dobel();
    const fotografer = t.pengguna();
    const lain = t.pengguna();
    await fotografer.foto.usulkanPemateri({
      pemateriId: sumber.id,
      berkas: berkas(),
    });
    const diTujuan = await fotografer.foto.usulkanPemateri({
      pemateriId: tujuan.id,
      berkas: berkas(),
    });
    const milikLain = await lain.foto.usulkanPemateri({ pemateriId: sumber.id, berkas: berkas() });

    await t.admin().admin.pemateri.gabung({ sumberId: sumber.id, tujuanId: tujuan.id });

    const antrean = await t.admin().admin.fotoPemateri.daftar();
    expect(antrean.map((f) => [f.id, f.pemateri.id]).toSorted()).toEqual(
      [
        [diTujuan.id, tujuan.id],
        [milikLain.id, tujuan.id],
      ].toSorted(),
    );
    expect(t.photoStorage.files.size).toBe(2);
  });

  it("menolak Pemateri yang sama, sudah digabung, tidak ada, atau tanpa peran Admin", async () => {
    const { tujuan, sumber } = await dobel();
    const admin = t.admin();
    await expect(
      admin.admin.pemateri.gabung({ sumberId: tujuan.id, tujuanId: tujuan.id }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Pilih dua Pemateri yang berbeda" });
    await expect(
      admin.admin.pemateri.gabung({ sumberId: crypto.randomUUID(), tujuanId: tujuan.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Pemateri sumber tidak ditemukan" });

    await admin.admin.pemateri.gabung({ sumberId: sumber.id, tujuanId: tujuan.id });
    const lain = await tanamPemateri(t.db, { name: "Budi" });
    await expect(
      admin.admin.pemateri.gabung({ sumberId: lain.id, tujuanId: sumber.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "Pemateri tujuan tidak ditemukan" });
    await expect(
      t.pengguna().admin.pemateri.gabung({ sumberId: lain.id, tujuanId: tujuan.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
