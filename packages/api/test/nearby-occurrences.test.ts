import type { Pattern } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import type { OccurrenceFilter } from "../src/occurrence/filter.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedException, seedPlace } from "./support/seed.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.
// Titik pengunjung: Monas. 0,01° lintang ≈ 1,1 km.
const MONAS = { lat: -6.1754, lng: 106.8272 };
const shift = (km: number) => ({ x: MONAS.lng, y: MONAS.lat - km / 111.2 });
const tuesday: Pattern = { kind: "weekly", days: ["tuesday"] };

describe("sesi.sekitar", () => {
  const t = useSeam1();
  /** Judul Kajian dari Sesi di sekitar Monas dengan filter itu. */
  const search = (filter: OccurrenceFilter) =>
    t
      .anonymous()
      .occurrence.nearby({ from: { kind: "coordinates", ...MONAS }, filter })
      .then((h) => h.occurrences.map((s) => s.lecture.title));

  it("mengembalikan Sesi hari ini di sekitar koordinat, urut jam lalu jarak", async () => {
    const near = await seedPlace(t.db, { name: "Masjid Dekat", location: shift(1) });
    const far = await seedPlace(t.db, { name: "Masjid Jauh", location: shift(5) });
    const outsideRadius = await seedPlace(t.db, { name: "Masjid Bandung", location: shift(120) });
    await seedLecture(t.db, {
      placeId: far.id,
      title: "Sirah",
      pattern: tuesday,
      timing: { kind: "fixed", time: "19:30" },
    });
    await seedLecture(t.db, {
      placeId: near.id,
      title: "Tafsir",
      pattern: tuesday,
      timing: { kind: "fixed", time: "19:30" },
    });
    await seedLecture(t.db, {
      placeId: near.id,
      title: "Fiqih",
      pattern: tuesday,
      timing: { kind: "fixed", time: "20:00" },
    });
    await seedLecture(t.db, {
      placeId: far.id,
      title: "Kitab Tauhid",
      pattern: tuesday,
      timing: { kind: "fixed", time: "05:30" },
    });
    await seedLecture(t.db, {
      placeId: near.id,
      title: "Hari lain",
      pattern: { kind: "weekly", days: ["wednesday"] },
    });
    await seedLecture(t.db, { placeId: outsideRadius.id, title: "Terlalu jauh", pattern: tuesday });

    const result = await t.anonymous().occurrence.nearby({
      from: { kind: "coordinates", ...MONAS },
    });

    expect(result.date).toBe("2026-12-15");
    expect(
      result.occurrences.map((s) => [
        s.occurrence.startTime,
        s.lecture.title,
        s.place.name,
        Math.round(s.distanceMeters / 100) / 10,
      ]),
    ).toEqual([
      ["05:30", "Kitab Tauhid", "Masjid Jauh", 5],
      ["19:30", "Tafsir", "Masjid Dekat", 1],
      ["19:30", "Sirah", "Masjid Jauh", 5],
      ["20:00", "Fiqih", "Masjid Dekat", 1],
    ]);
  });

  it("memakai titik tengah kota bila pengunjung memilih kota", async () => {
    const bandung = await seedPlace(t.db, {
      name: "Masjid Pusdai",
      location: { x: 107.6311, y: -6.9025 },
    });
    const jakarta = await seedPlace(t.db, { name: "Masjid Istiqlal", location: shift(0.5) });
    await seedLecture(t.db, { placeId: bandung.id, title: "Kajian Bandung" });
    await seedLecture(t.db, { placeId: jakarta.id, title: "Kajian Jakarta" });

    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "city", city: "bandung" } });

    expect(result.center).toEqual({ lat: -6.9175, lng: 107.6191, timeZone: "WIB" });
    expect(result.occurrences.map((s) => s.lecture.title)).toEqual(["Kajian Bandung"]);
    expect(result.occurrences[0]!.distanceMeters).toBeGreaterThan(2000);
    expect(result.occurrences[0]!.distanceMeters).toBeLessThan(2500);
  });

  it("menentukan hari ini menurut zona waktu Tempat di sekitar titik pusat", async () => {
    // 23:30 WIB = 00:30 WITA esok harinya (Rabu) di Makassar.
    t.clock.set("2026-12-15T23:30:00+07:00");
    const makassar = { lat: -5.1477, lng: 119.4327 };
    const place = await seedPlace(t.db, {
      name: "Masjid Raya Makassar",
      location: { x: makassar.lng, y: makassar.lat - 0.01 },
      timeZone: "WITA",
    });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Kajian Rabu",
      pattern: { kind: "weekly", days: ["wednesday"] },
    });

    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "coordinates", ...makassar } });

    expect(result.center.timeZone).toBe("WITA");
    expect(result.date).toBe("2026-12-16");
    expect(result.occurrences.map((s) => [s.occurrence.date, s.lecture.title])).toEqual([
      ["2026-12-16", "Kajian Rabu"],
    ]);
  });

  it("zona waktu titik pusat diturunkan dari koordinatnya, juga tanpa Tempat di sekitar", async () => {
    // 23:30 WIB = 01:30 WIT esok harinya di Jayapura; tidak ada Tempat sama sekali.
    t.clock.set("2026-12-15T23:30:00+07:00");
    const jayapura = { lat: -2.5337, lng: 140.7181 };

    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "coordinates", ...jayapura } });

    expect(result.center.timeZone).toBe("WIT");
    expect(result.date).toBe("2026-12-16");
  });

  it("mengembalikan Sesi pada tanggal yang diminta", async () => {
    const place = await seedPlace(t.db, { location: shift(1) });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Kajian Jumat",
      pattern: { kind: "weekly", days: ["friday"] },
    });

    const result = await t.anonymous().occurrence.nearby({
      from: { kind: "coordinates", ...MONAS },
      date: "2026-12-18",
    });

    expect(result.date).toBe("2026-12-18");
    expect(result.occurrences.map((s) => [s.occurrence.date, s.lecture.title])).toEqual([
      ["2026-12-18", "Kajian Jumat"],
    ]);
  });

  it("memberi sholat berikutnya di titik pusat untuk hitung mundur", async () => {
    // Acuan Kemenag Jakarta 15 Des 2026: Isya 19:21; jam test 19:00 WIB.
    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "coordinates", ...MONAS } });

    const { prayer, date, time, at: timing } = result.nextPrayer;
    expect({ prayer, date }).toEqual({ prayer: "isha", date: "2026-12-15" });
    expect(time >= "19:18" && time <= "19:24").toBe(true);
    expect(timing).toBe(`2026-12-15T12:${time.slice(3)}:00.000Z`);
  });

  it("selepas Isya di kota pilihan, sholat berikutnya adalah Subuh esok", async () => {
    t.clock.set("2026-12-15T21:00:00+07:00");

    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "city", city: "bandung" } });

    expect(result.nextPrayer).toMatchObject({ prayer: "fajr", date: "2026-12-16" });
  });

  it("menyorot Sesi terdekat yang belum dimulai dan tidak libur", async () => {
    const near = await seedPlace(t.db, { name: "Masjid Dekat", location: shift(1) });
    const far = await seedPlace(t.db, { name: "Masjid Jauh", location: shift(3) });
    const lectureAtTime = (placeId: string, title: string, time: string) =>
      seedLecture(t.db, {
        placeId,
        title,
        pattern: { kind: "weekly", days: ["tuesday"] },
        timing: { kind: "fixed", time },
      });
    await lectureAtTime(near.id, "Sudah mulai", "18:30");
    const cancelled = await lectureAtTime(near.id, "Libur malam ini", "19:15");
    await seedException(t.db, {
      lectureId: cancelled.id,
      occurrenceDate: "2026-12-15",
      kind: "cancelled",
    });
    await lectureAtTime(far.id, "Jam sama, lebih jauh", "19:45");
    await lectureAtTime(near.id, "Sebentar lagi", "19:45");
    await lectureAtTime(near.id, "Nanti", "20:30");

    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "coordinates", ...MONAS } });

    expect(result.highlight?.lecture.title).toBe("Sebentar lagi");
    expect(result.highlight?.place.name).toBe("Masjid Dekat");
  });

  it("tanpa Sesi yang akan datang, tidak ada sorotan", async () => {
    t.clock.set("2026-12-15T22:00:00+07:00");
    const place = await seedPlace(t.db, { location: shift(1) });
    await seedLecture(t.db, {
      placeId: place.id,
      pattern: { kind: "weekly", days: ["tuesday"] },
    });

    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "coordinates", ...MONAS } });

    expect(result.occurrences).toHaveLength(1);
    expect(result.highlight).toBeNull();
  });

  it("ikut menampilkan Usulan, tetapi menyembunyikan Kajian Ditolak/Berhenti dan Tempat Ditolak", async () => {
    const place = await seedPlace(t.db, { location: shift(1) });
    const proposedPlace = await seedPlace(t.db, { location: shift(2), status: "proposed" });
    const rejectedPlace = await seedPlace(t.db, { location: shift(2), status: "rejected" });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Usulan",
      status: "proposed",
      pattern: tuesday,
    });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Ditolak",
      status: "rejected",
      pattern: tuesday,
    });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Berhenti",
      status: "discontinued",
      pattern: tuesday,
    });
    await seedLecture(t.db, {
      placeId: proposedPlace.id,
      title: "Di Tempat usulan",
      pattern: tuesday,
    });
    await seedLecture(t.db, {
      placeId: rejectedPlace.id,
      title: "Di Tempat ditolak",
      pattern: tuesday,
    });

    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "coordinates", ...MONAS } });

    expect(
      result.occurrences.map((s) => [s.lecture.title, s.lecture.status, s.place.status]).toSorted(),
    ).toEqual([
      ["Di Tempat usulan", "verified", "proposed"],
      ["Usulan", "proposed", "verified"],
    ]);
  });

  describe("filter", () => {
    it("hanya terverifikasi: Kajian dan Tempat Usulan disaring", async () => {
      const place = await seedPlace(t.db, { location: shift(1) });
      const proposedPlace = await seedPlace(t.db, { location: shift(2), status: "proposed" });
      await seedLecture(t.db, { placeId: place.id, title: "Pasti", pattern: tuesday });
      await seedLecture(t.db, {
        placeId: place.id,
        title: "Usulan",
        status: "proposed",
        pattern: tuesday,
      });
      await seedLecture(t.db, {
        placeId: proposedPlace.id,
        title: "Tempat usulan",
        pattern: tuesday,
      });

      expect(await search({ verifiedOnly: true })).toEqual(["Pasti"]);
    });

    it("khusus muslimah dan ada live", async () => {
      const place = await seedPlace(t.db, { location: shift(1) });
      await seedLecture(t.db, { placeId: place.id, title: "Umum", pattern: tuesday });
      await seedLecture(t.db, {
        placeId: place.id,
        title: "Muslimah",
        audience: "women",
        pattern: tuesday,
      });
      await seedLecture(t.db, {
        placeId: place.id,
        title: "Muslimah live",
        audience: "women",
        livestreamUrl: "https://youtube.com/@contoh",
        pattern: tuesday,
      });

      expect((await search({ womenOnly: true })).toSorted()).toEqual(["Muslimah", "Muslimah live"]);
      expect(await search({ hasLivestream: true })).toEqual(["Muslimah live"]);
    });

    it("rentang waktu memakai jam Sesi yang berlaku (pagi < 11:00, siang < 18:00, malam)", async () => {
      const place = await seedPlace(t.db, { location: shift(1) });
      const lecture = (title: string, timing: Parameters<typeof seedLecture>[1]["timing"]) =>
        seedLecture(t.db, { placeId: place.id, title, pattern: tuesday, timing });
      await lecture("Ba'da Subuh", { kind: "after_prayer", prayer: "fajr" });
      await lecture("Siang", { kind: "fixed", time: "13:00" });
      await lecture("Ba'da Maghrib", { kind: "after_prayer", prayer: "maghrib" });
      const shifted = await lecture("Malam digeser ke pagi", { kind: "fixed", time: "19:30" });
      await seedException(t.db, {
        lectureId: shifted.id,
        occurrenceDate: "2026-12-15",
        kind: "time_changed",
        time: "10:00",
      });

      expect(await search({ timings: ["evening"] })).toEqual(["Ba'da Maghrib"]);
      expect(await search({ timings: ["morning", "afternoon"] })).toEqual([
        "Ba'da Subuh",
        "Malam digeser ke pagi",
        "Siang",
      ]);
    });
  });
});
