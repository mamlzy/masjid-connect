import { places } from "@workspace/db";
import type { Pola } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian } from "./support/tanam.ts";

type TempatBaru = typeof places.$inferInsert;

/** Belum ada prosedur usulkan Tempat, jadi Tempat ditanam langsung. */
function tanamTempat(t: ReturnType<typeof useSeam1>, ...daftar: Partial<TempatBaru>[]) {
  return t.db
    .insert(places)
    .values(
      daftar.map((d, i) => ({
        kind: "mosque" as const,
        name: `Masjid ${i + 1}`,
        location: { x: 106.8, y: -6.2 },
        timeZone: "WIB" as const,
        status: "verified" as const,
        ...d,
      })),
    )
    .returning({ id: places.id, nama: places.name });
}

const sekali = (tanggal: string) => ({ kind: "one_off", date: tanggal }) as const;

// Sekitar Jakarta Pusat.
const JAKARTA_PUSAT = { barat: 106.8, selatan: -6.2, timur: 106.85, utara: -6.15 };

describe("peta.tempat", () => {
  const t = useSeam1();

  it("hanya mengembalikan Tempat di dalam bounding box", async () => {
    await tanamTempat(
      t,
      { name: "Masjid Istiqlal", location: { x: 106.8313, y: -6.1702 }, address: "Jakarta Pusat" },
      { name: "Masjid Raya Bogor", location: { x: 106.7972, y: -6.5944 } },
    );

    const hasil = await t.anonim().peta.tempat({ batas: JAKARTA_PUSAT, zoom: 15 });

    expect(hasil.cluster).toEqual([]);
    expect(hasil.tempat).toEqual([
      {
        id: expect.any(String),
        jenis: "mosque",
        nama: "Masjid Istiqlal",
        alamat: "Jakarta Pusat",
        lokasi: { lng: 106.8313, lat: -6.1702 },
        status: "verified",
        adaKajian: false,
      },
    ]);
  });

  it("menampilkan Usulan dengan statusnya dan menyembunyikan Tempat yang Ditolak", async () => {
    await tanamTempat(
      t,
      { name: "Masjid Cut Meutia", location: { x: 106.8317, y: -6.1868 }, status: "verified" },
      { name: "Aula Kajian Menteng", location: { x: 106.8325, y: -6.19 }, status: "proposed" },
      { name: "Masjid Palsu", location: { x: 106.83, y: -6.18 }, status: "rejected" },
    );

    const hasil = await t.anonim().peta.tempat({ batas: JAKARTA_PUSAT, zoom: 15 });

    expect(hasil.tempat.map(({ nama, status }) => ({ nama, status }))).toEqual(
      expect.arrayContaining([
        { nama: "Masjid Cut Meutia", status: "verified" },
        { nama: "Aula Kajian Menteng", status: "proposed" },
      ]),
    );
    expect(hasil.tempat).toHaveLength(2);
  });

  it("menandai Tempat yang punya Kajian aktif agar pinnya lebih menonjol", async () => {
    const [rutin, sekaliNanti, sekaliLewat, ditolak, berhenti, kosong] = await tanamTempat(
      t,
      { name: "Rutin", location: { x: 106.81, y: -6.16 } },
      { name: "Sekali nanti", location: { x: 106.82, y: -6.16 } },
      { name: "Sekali lewat", location: { x: 106.83, y: -6.16 } },
      { name: "Hanya Ditolak", location: { x: 106.84, y: -6.16 } },
      { name: "Hanya Berhenti", location: { x: 106.81, y: -6.17 } },
      { name: "Tanpa Kajian", location: { x: 106.82, y: -6.17 } },
    );
    await tanamKajian(t.db, { tempatId: rutin!.id, status: "proposed" });
    await tanamKajian(t.db, { tempatId: sekaliNanti!.id, pattern: sekali("2026-12-15") });
    await tanamKajian(t.db, { tempatId: sekaliLewat!.id, pattern: sekali("2026-12-14") });
    await tanamKajian(t.db, { tempatId: ditolak!.id, status: "rejected" });
    await tanamKajian(t.db, { tempatId: berhenti!.id, status: "discontinued" });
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
      { name: "Kajian Terverifikasi", location: { x: 106.81, y: -6.16 } },
      { name: "Kajian Usulan saja", location: { x: 106.82, y: -6.16 } },
      { name: "Tempat Usulan", location: { x: 106.83, y: -6.16 }, status: "proposed" },
    );
    await tanamKajian(t.db, { tempatId: verif!.id });
    await tanamKajian(t.db, { tempatId: usulanSaja!.id, status: "proposed" });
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
      { name: "Selasa malam", location: { x: 106.81, y: -6.16 } },
      { name: "Rabu pagi", location: { x: 106.82, y: -6.16 } },
      { name: "Muslimah", location: { x: 106.83, y: -6.16 } },
      { name: "Live", location: { x: 106.84, y: -6.16 } },
      { name: "Tanpa Kajian", location: { x: 106.81, y: -6.17 } },
    );
    const selasa: Pola = { kind: "weekly", days: ["tuesday"] };
    await tanamKajian(t.db, {
      tempatId: selasaMalam!.id,
      pattern: selasa,
      timing: { kind: "fixed", time: "19:30" },
    });
    await tanamKajian(t.db, {
      tempatId: rabuPagi!.id,
      pattern: { kind: "weekly", days: ["wednesday"] },
      timing: { kind: "fixed", time: "08:00" },
    });
    await tanamKajian(t.db, {
      tempatId: muslimah!.id,
      pattern: { kind: "weekly", days: ["thursday"] },
      timing: { kind: "fixed", time: "09:00" },
      audience: "women",
    });
    await tanamKajian(t.db, {
      tempatId: live!.id,
      pattern: { kind: "weekly", days: ["friday"] },
      timing: { kind: "fixed", time: "20:00" },
      livestreamUrl: "https://youtu.be/x",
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
      { name: "Masjid Istiqlal", location: { x: 106.8313, y: -6.1702 } },
      { name: "Musholla Pasar Baru", location: { x: 106.8345, y: -6.1665 } },
      { name: "Masjid Al-Azhar Gambir", location: { x: 106.828, y: -6.174 } },
    ];
    const BOGOR = { name: "Masjid Raya Bogor", location: { x: 106.7972, y: -6.5944 } };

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
        name: "Masjid Palsu",
        location: { x: 106.832, y: -6.171 },
        status: "rejected",
      });

      const hasil = await t.anonim().peta.tempat({ batas: JABODETABEK, zoom: 10 });

      expect(hasil.cluster.map((c) => c.jumlah)).toEqual([3]);
    });
  });
});
