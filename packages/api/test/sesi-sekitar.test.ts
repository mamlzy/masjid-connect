import type { Pola } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import type { FilterSesi } from "../src/sesi/filter.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamKajian, tanamPerubahan, tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.
// Titik pengunjung: Monas. 0,01° lintang ≈ 1,1 km.
const MONAS = { lat: -6.1754, lng: 106.8272 };
const geser = (km: number) => ({ x: MONAS.lng, y: MONAS.lat - km / 111.2 });
const selasa: Pola = { kind: "weekly", days: ["tuesday"] };

describe("sesi.sekitar", () => {
  const t = useSeam1();
  /** Judul Kajian dari Sesi di sekitar Monas dengan filter itu. */
  const cari = (filter: FilterSesi) =>
    t
      .anonim()
      .sesi.sekitar({ dari: { jenis: "koordinat", ...MONAS }, filter })
      .then((h) => h.sesi.map((s) => s.kajian.judul));

  it("mengembalikan Sesi hari ini di sekitar koordinat, urut jam lalu jarak", async () => {
    const dekat = await tanamTempat(t.db, { name: "Masjid Dekat", location: geser(1) });
    const jauh = await tanamTempat(t.db, { name: "Masjid Jauh", location: geser(5) });
    const luarRadius = await tanamTempat(t.db, { name: "Masjid Bandung", location: geser(120) });
    await tanamKajian(t.db, {
      tempatId: jauh.id,
      title: "Sirah",
      pattern: selasa,
      timing: { kind: "fixed", time: "19:30" },
    });
    await tanamKajian(t.db, {
      tempatId: dekat.id,
      title: "Tafsir",
      pattern: selasa,
      timing: { kind: "fixed", time: "19:30" },
    });
    await tanamKajian(t.db, {
      tempatId: dekat.id,
      title: "Fiqih",
      pattern: selasa,
      timing: { kind: "fixed", time: "20:00" },
    });
    await tanamKajian(t.db, {
      tempatId: jauh.id,
      title: "Kitab Tauhid",
      pattern: selasa,
      timing: { kind: "fixed", time: "05:30" },
    });
    await tanamKajian(t.db, {
      tempatId: dekat.id,
      title: "Hari lain",
      pattern: { kind: "weekly", days: ["wednesday"] },
    });
    await tanamKajian(t.db, { tempatId: luarRadius.id, title: "Terlalu jauh", pattern: selasa });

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
      name: "Masjid Pusdai",
      location: { x: 107.6311, y: -6.9025 },
    });
    const jakarta = await tanamTempat(t.db, { name: "Masjid Istiqlal", location: geser(0.5) });
    await tanamKajian(t.db, { tempatId: bandung.id, title: "Kajian Bandung" });
    await tanamKajian(t.db, { tempatId: jakarta.id, title: "Kajian Jakarta" });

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
      name: "Masjid Raya Makassar",
      location: { x: makassar.lng, y: makassar.lat - 0.01 },
      timeZone: "WITA",
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Kajian Rabu",
      pattern: { kind: "weekly", days: ["wednesday"] },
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
    const tempat = await tanamTempat(t.db, { location: geser(1) });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Kajian Jumat",
      pattern: { kind: "weekly", days: ["friday"] },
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
    expect({ sholat, tanggal }).toEqual({ sholat: "isha", tanggal: "2026-12-15" });
    expect(jam >= "19:18" && jam <= "19:24").toBe(true);
    expect(waktu).toBe(`2026-12-15T12:${jam.slice(3)}:00.000Z`);
  });

  it("selepas Isya di kota pilihan, sholat berikutnya adalah Subuh esok", async () => {
    t.clock.set("2026-12-15T21:00:00+07:00");

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "kota", kota: "bandung" } });

    expect(hasil.sholatBerikutnya).toMatchObject({ sholat: "fajr", tanggal: "2026-12-16" });
  });

  it("menyorot Sesi terdekat yang belum dimulai dan tidak libur", async () => {
    const dekat = await tanamTempat(t.db, { name: "Masjid Dekat", location: geser(1) });
    const jauh = await tanamTempat(t.db, { name: "Masjid Jauh", location: geser(3) });
    const kajianJam = (tempatId: string, judul: string, jam: string) =>
      tanamKajian(t.db, {
        tempatId,
        title: judul,
        pattern: { kind: "weekly", days: ["tuesday"] },
        timing: { kind: "fixed", time: jam },
      });
    await kajianJam(dekat.id, "Sudah mulai", "18:30");
    const libur = await kajianJam(dekat.id, "Libur malam ini", "19:15");
    await tanamPerubahan(t.db, {
      lectureId: libur.id,
      occurrenceDate: "2026-12-15",
      kind: "cancelled",
    });
    await kajianJam(jauh.id, "Jam sama, lebih jauh", "19:45");
    await kajianJam(dekat.id, "Sebentar lagi", "19:45");
    await kajianJam(dekat.id, "Nanti", "20:30");

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "koordinat", ...MONAS } });

    expect(hasil.sorotan?.kajian.judul).toBe("Sebentar lagi");
    expect(hasil.sorotan?.tempat.nama).toBe("Masjid Dekat");
  });

  it("tanpa Sesi yang akan datang, tidak ada sorotan", async () => {
    t.clock.set("2026-12-15T22:00:00+07:00");
    const tempat = await tanamTempat(t.db, { location: geser(1) });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      pattern: { kind: "weekly", days: ["tuesday"] },
    });

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "koordinat", ...MONAS } });

    expect(hasil.sesi).toHaveLength(1);
    expect(hasil.sorotan).toBeNull();
  });

  it("ikut menampilkan Usulan, tetapi menyembunyikan Kajian Ditolak/Berhenti dan Tempat Ditolak", async () => {
    const tempat = await tanamTempat(t.db, { location: geser(1) });
    const tempatUsulan = await tanamTempat(t.db, { location: geser(2), status: "proposed" });
    const tempatDitolak = await tanamTempat(t.db, { location: geser(2), status: "rejected" });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Usulan",
      status: "proposed",
      pattern: selasa,
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Ditolak",
      status: "rejected",
      pattern: selasa,
    });
    await tanamKajian(t.db, {
      tempatId: tempat.id,
      title: "Berhenti",
      status: "discontinued",
      pattern: selasa,
    });
    await tanamKajian(t.db, {
      tempatId: tempatUsulan.id,
      title: "Di Tempat usulan",
      pattern: selasa,
    });
    await tanamKajian(t.db, {
      tempatId: tempatDitolak.id,
      title: "Di Tempat ditolak",
      pattern: selasa,
    });

    const hasil = await t.anonim().sesi.sekitar({ dari: { jenis: "koordinat", ...MONAS } });

    expect(
      hasil.sesi.map((s) => [s.kajian.judul, s.kajian.status, s.tempat.status]).toSorted(),
    ).toEqual([
      ["Di Tempat usulan", "verified", "proposed"],
      ["Usulan", "proposed", "verified"],
    ]);
  });

  describe("filter", () => {
    it("hanya terverifikasi: Kajian dan Tempat Usulan disaring", async () => {
      const tempat = await tanamTempat(t.db, { location: geser(1) });
      const tempatUsulan = await tanamTempat(t.db, { location: geser(2), status: "proposed" });
      await tanamKajian(t.db, { tempatId: tempat.id, title: "Pasti", pattern: selasa });
      await tanamKajian(t.db, {
        tempatId: tempat.id,
        title: "Usulan",
        status: "proposed",
        pattern: selasa,
      });
      await tanamKajian(t.db, {
        tempatId: tempatUsulan.id,
        title: "Tempat usulan",
        pattern: selasa,
      });

      expect(await cari({ hanyaTerverifikasi: true })).toEqual(["Pasti"]);
    });

    it("khusus muslimah dan ada live", async () => {
      const tempat = await tanamTempat(t.db, { location: geser(1) });
      await tanamKajian(t.db, { tempatId: tempat.id, title: "Umum", pattern: selasa });
      await tanamKajian(t.db, {
        tempatId: tempat.id,
        title: "Muslimah",
        audience: "women",
        pattern: selasa,
      });
      await tanamKajian(t.db, {
        tempatId: tempat.id,
        title: "Muslimah live",
        audience: "women",
        livestreamUrl: "https://youtube.com/@contoh",
        pattern: selasa,
      });

      expect((await cari({ khususMuslimah: true })).toSorted()).toEqual([
        "Muslimah",
        "Muslimah live",
      ]);
      expect(await cari({ adaLive: true })).toEqual(["Muslimah live"]);
    });

    it("rentang waktu memakai jam Sesi yang berlaku (pagi < 11:00, siang < 18:00, malam)", async () => {
      const tempat = await tanamTempat(t.db, { location: geser(1) });
      const kajian = (judul: string, waktu: Parameters<typeof tanamKajian>[1]["timing"]) =>
        tanamKajian(t.db, { tempatId: tempat.id, title: judul, pattern: selasa, timing: waktu });
      await kajian("Ba'da Subuh", { kind: "after_prayer", prayer: "fajr" });
      await kajian("Siang", { kind: "fixed", time: "13:00" });
      await kajian("Ba'da Maghrib", { kind: "after_prayer", prayer: "maghrib" });
      const digeser = await kajian("Malam digeser ke pagi", { kind: "fixed", time: "19:30" });
      await tanamPerubahan(t.db, {
        lectureId: digeser.id,
        occurrenceDate: "2026-12-15",
        kind: "time_changed",
        time: "10:00",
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
