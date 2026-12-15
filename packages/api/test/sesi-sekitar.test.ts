import type { Pola } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import type { FilterSesi } from "../src/sesi/filter.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.
// Titik pengunjung: Monas. 0,01° lintang ≈ 1,1 km.
const MONAS = { lat: -6.1754, lng: 106.8272 };
const geser = (km: number) => ({ x: MONAS.lng, y: MONAS.lat - km / 111.2 });
const selasa: Pola = { jenis: "mingguan", hari: ["selasa"] };

describe("sesi.sekitar", () => {
  const t = useSeam1();
  /** Judul Kajian dari Sesi di sekitar Monas dengan filter itu. */
  const cari = (filter: FilterSesi) =>
    t
      .anonim()
      .sesi.sekitar({ dari: { jenis: "koordinat", ...MONAS }, filter })
      .then((h) => h.sesi.map((s) => s.kajian.judul));

  it("mengembalikan Sesi hari ini di sekitar koordinat, urut jam lalu jarak", async () => {
    const dekat = await tanamTempat(t.db, { nama: "Masjid Dekat", lokasi: geser(1) });
    const jauh = await tanamTempat(t.db, { nama: "Masjid Jauh", lokasi: geser(5) });
    const luarRadius = await tanamTempat(t.db, { nama: "Masjid Bandung", lokasi: geser(120) });
    await tanamKajian(t.db, {
      tempatId: jauh.id,
      judul: "Sirah",
      pola: selasa,
      waktu: { jenis: "jam", jam: "19:30" },
    });
    await tanamKajian(t.db, {
      tempatId: dekat.id,
      judul: "Tafsir",
      pola: selasa,
      waktu: { jenis: "jam", jam: "19:30" },
    });
    await tanamKajian(t.db, {
      tempatId: dekat.id,
      judul: "Fiqih",
      pola: selasa,
      waktu: { jenis: "jam", jam: "20:00" },
    });
    await tanamKajian(t.db, {
      tempatId: jauh.id,
      judul: "Kitab Tauhid",
      pola: selasa,
      waktu: { jenis: "jam", jam: "05:30" },
    });
    await tanamKajian(t.db, {
      tempatId: dekat.id,
      judul: "Hari lain",
      pola: { jenis: "mingguan", hari: ["rabu"] },
    });
    await tanamKajian(t.db, { tempatId: luarRadius.id, judul: "Terlalu jauh", pola: selasa });

    const hasil = await t.anonim().sesi.sekitar({
      dari: { jenis: "koordinat", ...MONAS },
    });

    expect(hasil.tanggal).toBe("2026-12-15");
    expect(
      hasil.sesi.map((s) => [
        s.sesi.jamMulai,
        s.kajian.judul,
        s.tempat.nama,
        Math.round(s.jarakMeter / 100) / 10,
      ]),
    ).toEqual([
      ["05:30", "Kitab Tauhid", "Masjid Jauh", 5],
      ["19:30", "Tafsir", "Masjid Dekat", 1],
      ["19:30", "Sirah", "Masjid Jauh", 5],
      ["20:00", "Fiqih", "Masjid Dekat", 1],
    ]);
  });

  it("memakai titik tengah kota bila pengunjung memilih kota", async () => {
    const bandung = await tanamTempat(t.db, {
      nama: "Masjid Pusdai",
      lokasi: { x: 107.6311, y: -6.9025 },
    });
    const jakarta = await tanamTempat(t.db, { nama: "Masjid Istiqlal", lokasi: geser(0.5) });
    await tanamKajian(t.db, { tempatId: bandung.id, judul: "Kajian Bandung" });
    await tanamKajian(t.db, { tempatId: jakarta.id, judul: "Kajian Jakarta" });

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "kota", kota: "bandung" } });

    expect(hasil.pusat).toEqual({ lat: -6.9175, lng: 107.6191, zonaWaktu: "WIB" });
    expect(hasil.sesi.map((s) => s.kajian.judul)).toEqual(["Kajian Bandung"]);
    expect(hasil.sesi[0]!.jarakMeter).toBeGreaterThan(2000);
    expect(hasil.sesi[0]!.jarakMeter).toBeLessThan(2500);
  });

  it("menentukan hari ini menurut zona waktu Tempat di sekitar titik pusat", async () => {
    // 23:30 WIB = 00:30 WITA esok harinya (Rabu) di Makassar.
    t.clock.set("2026-12-15T23:30:00+07:00");
    const makassar = { lat: -5.1477, lng: 119.4327 };
    const tempat = await tanamTempat(t.db, {
      nama: "Masjid Raya Makassar",
      lokasi: { x: makassar.lng, y: makassar.lat - 0.01 },
      zonaWaktu: "WITA",
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Kajian Rabu",
      pola: { jenis: "mingguan", hari: ["rabu"] },
    });

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "koordinat", ...makassar } });

    expect(hasil.pusat.zonaWaktu).toBe("WITA");
    expect(hasil.tanggal).toBe("2026-12-16");
    expect(hasil.sesi.map((s) => [s.sesi.tanggal, s.kajian.judul])).toEqual([
      ["2026-12-16", "Kajian Rabu"],
    ]);
  });

  it("zona waktu titik pusat diturunkan dari koordinatnya, juga tanpa Tempat di sekitar", async () => {
    // 23:30 WIB = 01:30 WIT esok harinya di Jayapura; tidak ada Tempat sama sekali.
    t.clock.set("2026-12-15T23:30:00+07:00");
    const jayapura = { lat: -2.5337, lng: 140.7181 };

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "koordinat", ...jayapura } });

    expect(hasil.pusat.zonaWaktu).toBe("WIT");
    expect(hasil.tanggal).toBe("2026-12-16");
  });

  it("mengembalikan Sesi pada tanggal yang diminta", async () => {
    const tempat = await tanamTempat(t.db, { lokasi: geser(1) });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Kajian Jumat",
      pola: { jenis: "mingguan", hari: ["jumat"] },
    });

    const hasil = await t.anonim().sesi.sekitar({
      dari: { jenis: "koordinat", ...MONAS },
      tanggal: "2026-12-18",
    });

    expect(hasil.tanggal).toBe("2026-12-18");
    expect(hasil.sesi.map((s) => [s.sesi.tanggal, s.kajian.judul])).toEqual([
      ["2026-12-18", "Kajian Jumat"],
    ]);
  });

  it("memberi sholat berikutnya di titik pusat untuk hitung mundur", async () => {
    // Acuan Kemenag Jakarta 15 Des 2026: Isya 19:21; jam test 19:00 WIB.
    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "koordinat", ...MONAS } });

    const { sholat, tanggal, jam, waktu } = hasil.sholatBerikutnya;
    expect({ sholat, tanggal }).toEqual({ sholat: "isya", tanggal: "2026-12-15" });
    expect(jam >= "19:18" && jam <= "19:24").toBe(true);
    expect(waktu).toBe(`2026-12-15T12:${jam.slice(3)}:00.000Z`);
  });

  it("selepas Isya di kota pilihan, sholat berikutnya adalah Subuh esok", async () => {
    t.clock.set("2026-12-15T21:00:00+07:00");

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "kota", kota: "bandung" } });

    expect(hasil.sholatBerikutnya).toMatchObject({ sholat: "subuh", tanggal: "2026-12-16" });
  });

  it("menyorot Sesi terdekat yang belum dimulai dan tidak libur", async () => {
    const dekat = await tanamTempat(t.db, { nama: "Masjid Dekat", lokasi: geser(1) });
    const jauh = await tanamTempat(t.db, { nama: "Masjid Jauh", lokasi: geser(3) });
    const kajianJam = (tempatId: string, judul: string, jam: string) =>
      tanamKajian(t.db, {
        tempatId,
        judul,
        pola: { jenis: "mingguan", hari: ["selasa"] },
        waktu: { jenis: "jam", jam },
      });
    await kajianJam(dekat.id, "Sudah mulai", "18:30");
    const libur = await kajianJam(dekat.id, "Libur malam ini", "19:15");
    await tanamPerubahan(t.db, { kajianId: libur.id, tanggal: "2026-12-15", jenis: "libur" });
    await kajianJam(jauh.id, "Jam sama, lebih jauh", "19:45");
    await kajianJam(dekat.id, "Sebentar lagi", "19:45");
    await kajianJam(dekat.id, "Nanti", "20:30");

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "koordinat", ...MONAS } });

    expect(hasil.sorotan?.kajian.judul).toBe("Sebentar lagi");
    expect(hasil.sorotan?.tempat.nama).toBe("Masjid Dekat");
  });

  it("tanpa Sesi yang akan datang, tidak ada sorotan", async () => {
    t.clock.set("2026-12-15T22:00:00+07:00");
    const tempat = await tanamTempat(t.db, { lokasi: geser(1) });
    await tanamKajian(t.db, { tempatId: tempat.id, pola: { jenis: "mingguan", hari: ["selasa"] } });

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "koordinat", ...MONAS } });

    expect(hasil.sesi).toHaveLength(1);
    expect(hasil.sorotan).toBeNull();
  });

  it("ikut menampilkan Usulan, tetapi menyembunyikan Kajian Ditolak/Berhenti dan Tempat Ditolak", async () => {
    const tempat = await tanamTempat(t.db, { lokasi: geser(1) });
    const tempatUsulan = await tanamTempat(t.db, { lokasi: geser(2), status: "usulan" });
    const tempatDitolak = await tanamTempat(t.db, { lokasi: geser(2), status: "ditolak" });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Usulan",
      status: "usulan",
      pola: selasa,
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Ditolak",
      status: "ditolak",
      pola: selasa,
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      judul: "Berhenti",
      status: "berhenti",
      pola: selasa,
    });
    await tanamKajian(t.db, { tempatId: tempatUsulan.id, judul: "Di Tempat usulan", pola: selasa });
    await tanamKajian(t.db, {
      tempatId: tempatDitolak.id,
      judul: "Di Tempat ditolak",
      pola: selasa,
    });

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "koordinat", ...MONAS } });

    expect(
      hasil.sesi.map((s) => [s.kajian.judul, s.kajian.status, s.tempat.status]).toSorted(),
    ).toEqual([
      ["Di Tempat usulan", "terverifikasi", "usulan"],
      ["Usulan", "usulan", "terverifikasi"],
    ]);
  });

  describe("filter", () => {
    it("hanya terverifikasi: Kajian dan Tempat Usulan disaring", async () => {
      const tempat = await tanamTempat(t.db, { lokasi: geser(1) });
      const tempatUsulan = await tanamTempat(t.db, { lokasi: geser(2), status: "usulan" });
      await tanamKajian(t.db, { tempatId: tempat.id, judul: "Pasti", pola: selasa });
      await tanamKajian(t.db, {
        tempatId: tempat.id,
        judul: "Usulan",
        status: "usulan",
        pola: selasa,
      });
      await tanamKajian(t.db, { tempatId: tempatUsulan.id, judul: "Tempat usulan", pola: selasa });

      expect(await cari({ hanyaTerverifikasi: true })).toEqual(["Pasti"]);
    });

    it("khusus muslimah dan ada live", async () => {
      const tempat = await tanamTempat(t.db, { lokasi: geser(1) });
      await tanamKajian(t.db, { tempatId: tempat.id, judul: "Umum", pola: selasa });
      await tanamKajian(t.db, {
        tempatId: tempat.id,
        judul: "Muslimah",
        audiens: "muslimah",
        pola: selasa,
      });
      await tanamKajian(t.db, {
        tempatId: tempat.id,
        judul: "Muslimah live",
        audiens: "muslimah",
        linkLive: "https://youtube.com/@contoh",
        pola: selasa,
      });

      expect((await cari({ khususMuslimah: true })).toSorted()).toEqual([
        "Muslimah",
        "Muslimah live",
      ]);
      expect(await cari({ adaLive: true })).toEqual(["Muslimah live"]);
    });

    it("rentang waktu memakai jam Sesi yang berlaku (pagi < 11:00, siang < 18:00, malam)", async () => {
      const tempat = await tanamTempat(t.db, { lokasi: geser(1) });
      const kajian = (judul: string, waktu: Parameters<typeof tanamKajian>[1]["waktu"]) =>
        tanamKajian(t.db, { tempatId: tempat.id, judul, pola: selasa, waktu });
      await kajian("Ba'da Subuh", { jenis: "bada", sholat: "subuh" });
      await kajian("Siang", { jenis: "jam", jam: "13:00" });
      await kajian("Ba'da Maghrib", { jenis: "bada", sholat: "maghrib" });
      const digeser = await kajian("Malam digeser ke pagi", { jenis: "jam", jam: "19:30" });
      await tanamPerubahan(t.db, {
        kajianId: digeser.id,
        tanggal: "2026-12-15",
        jenis: "ganti_jam",
        jam: "10:00",
      });

      expect(await cari({ waktu: ["malam"] })).toEqual(["Ba'da Maghrib"]);
      expect(await cari({ waktu: ["pagi", "siang"] })).toEqual([
        "Ba'da Subuh",
        "Malam digeser ke pagi",
        "Siang",
      ]);
    });
  });
});
