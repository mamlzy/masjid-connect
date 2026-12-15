import { tempat } from "@workspace/db";
import type { Pola } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian } from "./support/tanam.ts";

type TempatBaru = typeof tempat.$inferInsert;

/** Belum ada prosedur usulkan Tempat, jadi Tempat ditanam langsung. */
function tanamTempat(t: ReturnType<typeof useSeam1>, ...daftar: Partial<TempatBaru>[]) {
  return t.db
    .insert(tempat)
    .values(
      daftar.map((d, i) => ({
        jenis: "masjid" as const,
        nama: `Masjid ${i + 1}`,
        lokasi: { x: 106.8, y: -6.2 },
        zonaWaktu: "WIB" as const,
        status: "terverifikasi" as const,
        ...d,
      })),
    )
    .returning({ id: tempat.id, nama: tempat.nama });
}

const sekali = (tanggal: string) => ({ jenis: "sekali", tanggal }) as const;

// Sekitar Jakarta Pusat.
const JAKARTA_PUSAT = { barat: 106.8, selatan: -6.2, timur: 106.85, utara: -6.15 };

describe("peta.tempat", () => {
  const t = useSeam1();

  it("hanya mengembalikan Tempat di dalam bounding box", async () => {
    await tanamTempat(
      t,
      { nama: "Masjid Istiqlal", lokasi: { x: 106.8313, y: -6.1702 }, alamat: "Jakarta Pusat" },
      { nama: "Masjid Raya Bogor", lokasi: { x: 106.7972, y: -6.5944 } },
    );

    const hasil = await t.anonim().peta.tempat({ batas: JAKARTA_PUSAT, zoom: 15 });

    expect(hasil.cluster).toEqual([]);
    expect(hasil.tempat).toEqual([
      {
        id: expect.any(String),
        jenis: "masjid",
        nama: "Masjid Istiqlal",
        alamat: "Jakarta Pusat",
        lokasi: { lng: 106.8313, lat: -6.1702 },
        status: "terverifikasi",
        adaKajian: false,
      },
    ]);
  });

  it("menampilkan Usulan dengan statusnya dan menyembunyikan Tempat yang Ditolak", async () => {
    await tanamTempat(
      t,
      { nama: "Masjid Cut Meutia", lokasi: { x: 106.8317, y: -6.1868 }, status: "terverifikasi" },
      { nama: "Aula Kajian Menteng", lokasi: { x: 106.8325, y: -6.19 }, status: "usulan" },
      { nama: "Masjid Palsu", lokasi: { x: 106.83, y: -6.18 }, status: "ditolak" },
    );

    const hasil = await t.anonim().peta.tempat({ batas: JAKARTA_PUSAT, zoom: 15 });

    expect(hasil.tempat.map(({ nama, status }) => ({ nama, status }))).toEqual(
      expect.arrayContaining([
        { nama: "Masjid Cut Meutia", status: "terverifikasi" },
        { nama: "Aula Kajian Menteng", status: "usulan" },
      ]),
    );
    expect(hasil.tempat).toHaveLength(2);
  });

  it("menandai Tempat yang punya Kajian aktif agar pinnya lebih menonjol", async () => {
    const [rutin, sekaliNanti, sekaliLewat, ditolak, berhenti, kosong] = await tanamTempat(
      t,
      { nama: "Rutin", lokasi: { x: 106.81, y: -6.16 } },
      { nama: "Sekali nanti", lokasi: { x: 106.82, y: -6.16 } },
      { nama: "Sekali lewat", lokasi: { x: 106.83, y: -6.16 } },
      { nama: "Hanya Ditolak", lokasi: { x: 106.84, y: -6.16 } },
      { nama: "Hanya Berhenti", lokasi: { x: 106.81, y: -6.17 } },
      { nama: "Tanpa Kajian", lokasi: { x: 106.82, y: -6.17 } },
    );
    await tanamKajian(t.db, { tempatId: rutin!.id, status: "usulan" });
    await tanamKajian(t.db, { tempatId: sekaliNanti!.id, pola: sekali("2026-12-15") });
    await tanamKajian(t.db, { tempatId: sekaliLewat!.id, pola: sekali("2026-12-14") });
    await tanamKajian(t.db, { tempatId: ditolak!.id, status: "ditolak" });
    await tanamKajian(t.db, { tempatId: berhenti!.id, status: "berhenti" });
    void kosong;

    const hasil = await t.anonim().peta.tempat({ batas: JAKARTA_PUSAT, zoom: 15 });

    const adaKajian = Object.fromEntries(hasil.tempat.map((p) => [p.nama, p.adaKajian]));
    expect(adaKajian).toEqual({
      Rutin: true,
      "Sekali nanti": true,
      "Sekali lewat": false,
      "Hanya Ditolak": false,
      "Hanya Berhenti": false,
      "Tanpa Kajian": false,
    });
  });

  it("filter hanya terverifikasi menyembunyikan Tempat dan Kajian yang masih Usulan", async () => {
    const [verif, usulanSaja, tempatUsulan] = await tanamTempat(
      t,
      { nama: "Kajian Terverifikasi", lokasi: { x: 106.81, y: -6.16 } },
      { nama: "Kajian Usulan saja", lokasi: { x: 106.82, y: -6.16 } },
      { nama: "Tempat Usulan", lokasi: { x: 106.83, y: -6.16 }, status: "usulan" },
    );
    await tanamKajian(t.db, { tempatId: verif!.id });
    await tanamKajian(t.db, { tempatId: usulanSaja!.id, status: "usulan" });
    await tanamKajian(t.db, { tempatId: tempatUsulan!.id });

    const hasil = await t.anonim().peta.tempat({
      batas: JAKARTA_PUSAT,
      zoom: 15,
      filter: { hanyaTerverifikasi: true },
    });

    expect(Object.fromEntries(hasil.tempat.map((p) => [p.nama, p.adaKajian]))).toEqual({
      "Kajian Terverifikasi": true,
      "Kajian Usulan saja": false,
    });
    const cluster = await t.anonim().peta.tempat({
      batas: JAKARTA_PUSAT,
      zoom: 5,
      filter: { hanyaTerverifikasi: true },
    });
    expect(cluster.cluster.map((c) => c.jumlah)).toEqual([2]);
  });

  it("chip Hari ini, Khusus muslimah, Malam, Live menentukan pin mana yang menonjol", async () => {
    // Jam test default: Selasa 2026-12-15 19:00 WIB.
    const [selasaMalam, rabuPagi, muslimah, live, kosong] = await tanamTempat(
      t,
      { nama: "Selasa malam", lokasi: { x: 106.81, y: -6.16 } },
      { nama: "Rabu pagi", lokasi: { x: 106.82, y: -6.16 } },
      { nama: "Muslimah", lokasi: { x: 106.83, y: -6.16 } },
      { nama: "Live", lokasi: { x: 106.84, y: -6.16 } },
      { nama: "Tanpa Kajian", lokasi: { x: 106.81, y: -6.17 } },
    );
    const selasa: Pola = { jenis: "mingguan", hari: ["selasa"] };
    await tanamKajian(t.db, {
      tempatId: selasaMalam!.id,
      pola: selasa,
      waktu: { jenis: "jam", jam: "19:30" },
    });
    await tanamKajian(t.db, {
      tempatId: rabuPagi!.id,
      pola: { jenis: "mingguan", hari: ["rabu"] },
      waktu: { jenis: "jam", jam: "08:00" },
    });
    await tanamKajian(t.db, {
      tempatId: muslimah!.id,
      pola: { jenis: "mingguan", hari: ["kamis"] },
      waktu: { jenis: "jam", jam: "09:00" },
      audiens: "muslimah",
    });
    await tanamKajian(t.db, {
      tempatId: live!.id,
      pola: { jenis: "mingguan", hari: ["jumat"] },
      waktu: { jenis: "jam", jam: "20:00" },
      linkLive: "https://youtu.be/x",
    });
    void kosong;

    const menonjol = async (filter: object) =>
      (await t.anonim().peta.tempat({ batas: JAKARTA_PUSAT, zoom: 15, filter })).tempat
        .filter((p) => p.adaKajian)
        .map((p) => p.nama)
        .toSorted();

    // Tanpa chip: semua Tempat dengan Kajian aktif.
    expect(await menonjol({})).toEqual(["Live", "Muslimah", "Rabu pagi", "Selasa malam"]);
    expect(await menonjol({ hariIni: true })).toEqual(["Selasa malam"]);
    // Tanpa "Hari ini", chip lain berlaku untuk tujuh hari ke depan.
    expect(await menonjol({ waktu: ["malam"] })).toEqual(["Live", "Selasa malam"]);
    expect(await menonjol({ waktu: ["pagi"] })).toEqual(["Muslimah", "Rabu pagi"]);
    expect(await menonjol({ khususMuslimah: true })).toEqual(["Muslimah"]);
    expect(await menonjol({ adaLive: true })).toEqual(["Live"]);
    expect(await menonjol({ hariIni: true, adaLive: true })).toEqual([]);
    // Tempat tanpa Kajian yang cocok tetap tampil, hanya tidak menonjol.
    expect(
      (await t.anonim().peta.tempat({ batas: JAKARTA_PUSAT, zoom: 15, filter: { hariIni: true } }))
        .tempat,
    ).toHaveLength(5);
  });

  it("menolak batas peta yang terbalik dengan BAD_REQUEST", async () => {
    await expect(
      t.anonim().peta.tempat({
        batas: { barat: 106.85, selatan: -6.2, timur: 106.8, utara: -6.15 },
        zoom: 15,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  describe("clustering di zoom rendah", () => {
    // Jabodetabek
    const JABODETABEK = { barat: 106.5, selatan: -6.7, timur: 107.1, utara: -6.0 };
    // Tiga Tempat berjarak ratusan meter di sekitar Istiqlal, satu jauh di Bogor.
    const DEKAT_ISTIQLAL = [
      { nama: "Masjid Istiqlal", lokasi: { x: 106.8313, y: -6.1702 } },
      { nama: "Musholla Pasar Baru", lokasi: { x: 106.8345, y: -6.1665 } },
      { nama: "Masjid Al-Azhar Gambir", lokasi: { x: 106.828, y: -6.174 } },
    ];
    const BOGOR = { nama: "Masjid Raya Bogor", lokasi: { x: 106.7972, y: -6.5944 } };

    it("menggabungkan Tempat yang berdekatan menjadi cluster berangka", async () => {
      await tanamTempat(t, ...DEKAT_ISTIQLAL, BOGOR);

      const hasil = await t.anonim().peta.tempat({ batas: JABODETABEK, zoom: 10 });

      expect(hasil.cluster).toHaveLength(1);
      const [cluster] = hasil.cluster;
      expect(cluster?.jumlah).toBe(3);
      expect(cluster?.lokasi.lng).toBeCloseTo(106.831, 2);
      expect(cluster?.lokasi.lat).toBeCloseTo(-6.17, 2);
      // Tempat yang menyendiri tetap tampil sebagai pin.
      expect(hasil.tempat.map((x) => x.nama)).toEqual(["Masjid Raya Bogor"]);
    });

    it("memecah cluster menjadi pin saat di-zoom in", async () => {
      await tanamTempat(t, ...DEKAT_ISTIQLAL, BOGOR);

      const hasil = await t.anonim().peta.tempat({ batas: JABODETABEK, zoom: 16 });

      expect(hasil.cluster).toEqual([]);
      expect(hasil.tempat).toHaveLength(4);
    });

    it("tidak menghitung Tempat yang Ditolak di dalam cluster", async () => {
      await tanamTempat(t, ...DEKAT_ISTIQLAL, {
        nama: "Masjid Palsu",
        lokasi: { x: 106.832, y: -6.171 },
        status: "ditolak",
      });

      const hasil = await t.anonim().peta.tempat({ batas: JABODETABEK, zoom: 10 });

      expect(hasil.cluster.map((c) => c.jumlah)).toEqual([3]);
    });
  });
});
