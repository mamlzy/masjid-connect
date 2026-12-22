import type { Pattern } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import type { OccurrenceFilter } from "../src/occurrence/filter.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedException, seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB.
// Visitor's position: Monas. 0.01° latitude ≈ 1.1 km.
const MONAS = { lat: -6.1754, lng: 106.8272 };
const shift = (km: number) => ({ x: MONAS.lng, y: MONAS.lat - km / 111.2 });
const tuesday: Pattern = { kind: "weekly", days: ["tuesday"] };

describe("occurrence.nearby", () => {
  const t = useSeam1();
  /** Lecture titles of the Occurrences around Monas with that filter. */
  const search = (filter: OccurrenceFilter) =>
    t
      .anonymous()
      .occurrence.nearby({ from: { kind: "coordinates", ...MONAS }, filter })
      .then((result) => result.occurrences.map((occurrence) => occurrence.lecture.title));

  it("returns today's Occurrences around the coordinates, ordered by time then distance", async () => {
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
      result.occurrences.map((occurrence) => [
        occurrence.occurrence.startTime,
        occurrence.lecture.title,
        occurrence.place.name,
        Math.round(occurrence.distanceMeters / 100) / 10,
      ]),
    ).toEqual([
      ["05:30", "Kitab Tauhid", "Masjid Jauh", 5],
      ["19:30", "Tafsir", "Masjid Dekat", 1],
      ["19:30", "Sirah", "Masjid Jauh", 5],
      ["20:00", "Fiqih", "Masjid Dekat", 1],
    ]);
  });

  it("uses the city centre when the visitor picks a city", async () => {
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
    expect(result.occurrences.map((occurrence) => occurrence.lecture.title)).toEqual([
      "Kajian Bandung",
    ]);
    expect(result.occurrences[0]!.distanceMeters).toBeGreaterThan(2000);
    expect(result.occurrences[0]!.distanceMeters).toBeLessThan(2500);
  });

  it("decides today by the time zone of the Places around the centre", async () => {
    // 23:30 WIB = 00:30 WITA the next day (Wednesday) in Makassar.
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
    expect(
      result.occurrences.map((occurrence) => [
        occurrence.occurrence.date,
        occurrence.lecture.title,
      ]),
    ).toEqual([["2026-12-16", "Kajian Rabu"]]);
  });

  it("the centre's time zone is derived from its coordinates, even with no Places around", async () => {
    // 23:30 WIB = 01:30 WIT the next day in Jayapura; no Places at all.
    t.clock.set("2026-12-15T23:30:00+07:00");
    const jayapura = { lat: -2.5337, lng: 140.7181 };

    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "coordinates", ...jayapura } });

    expect(result.center.timeZone).toBe("WIT");
    expect(result.date).toBe("2026-12-16");
  });

  it("follows the chosen city's time zone for today and prayer times", async () => {
    // 23:30 WIB = 00:30 WITA and 01:30 WIT, both already Wednesday.
    t.clock.set("2026-12-15T23:30:00+07:00");
    const place = await seedPlace(t.db, {
      name: "Masjid Raya Makassar",
      location: { x: 119.4239, y: -5.1328 },
      timeZone: "WITA",
    });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Kajian Rabu",
      pattern: { kind: "weekly", days: ["wednesday"] },
    });

    const makassar = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "city", city: "kota-makassar" } });
    const jayapura = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "city", city: "kota-jayapura" } });

    expect(makassar.center.timeZone).toBe("WITA");
    expect(makassar.date).toBe("2026-12-16");
    expect(makassar.occurrences.map((occurrence) => occurrence.lecture.title)).toEqual([
      "Kajian Rabu",
    ]);
    // Fajr in Makassar is about 04:30 WITA in December.
    expect(makassar.nextPrayer).toMatchObject({ prayer: "fajr", date: "2026-12-16" });
    expect(makassar.nextPrayer.time >= "04:15" && makassar.nextPrayer.time <= "04:45").toBe(true);

    expect(jayapura.center.timeZone).toBe("WIT");
    expect(jayapura.date).toBe("2026-12-16");
    expect(jayapura.nextPrayer).toMatchObject({ prayer: "fajr", date: "2026-12-16" });
  });

  it("rejects a city that is not in the list", async () => {
    await expect(
      t.anonymous().occurrence.nearby({ from: { kind: "city", city: "atlantis" } }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("returns Occurrences on the requested date", async () => {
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
    expect(
      result.occurrences.map((occurrence) => [
        occurrence.occurrence.date,
        occurrence.lecture.title,
      ]),
    ).toEqual([["2026-12-18", "Kajian Jumat"]]);
  });

  it("gives the next prayer at the centre for the countdown", async () => {
    // Kemenag reference for Jakarta, 15 Dec 2026: Isha 19:21; test clock 19:00 WIB.
    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "coordinates", ...MONAS } });

    const { prayer, date, time, at: timing } = result.nextPrayer;
    expect({ prayer, date }).toEqual({ prayer: "isha", date: "2026-12-15" });
    expect(time >= "19:18" && time <= "19:24").toBe(true);
    expect(timing).toBe(`2026-12-15T12:${time.slice(3)}:00.000Z`);
  });

  it("after Isha in the chosen city, the next prayer is tomorrow's Fajr", async () => {
    t.clock.set("2026-12-15T21:00:00+07:00");

    const result = await t
      .anonymous()
      .occurrence.nearby({ from: { kind: "city", city: "bandung" } });

    expect(result.nextPrayer).toMatchObject({ prayer: "fajr", date: "2026-12-16" });
  });

  it("highlights the nearest Occurrence that has not started and is not cancelled", async () => {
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

  it("with no upcoming Occurrence, there is no highlight", async () => {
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

  it("also shows Proposed data, but hides Rejected/Discontinued Lectures and Rejected Places", async () => {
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
      result.occurrences
        .map((occurrence) => [
          occurrence.lecture.title,
          occurrence.lecture.status,
          occurrence.place.status,
        ])
        .toSorted(),
    ).toEqual([
      ["Di Tempat usulan", "verified", "proposed"],
      ["Usulan", "proposed", "verified"],
    ]);
  });

  describe("filter", () => {
    it("verified only: Proposed Lectures and Places are filtered out", async () => {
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

    it("women only and has livestream", async () => {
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

    it("time ranges use the Occurrence's effective time (morning < 11:00, afternoon < 18:00, evening)", async () => {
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
