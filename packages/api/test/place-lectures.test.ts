import type { Pattern } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedException, seedPlace } from "./support/seed.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB, jadi pekannya Senin 14 s.d. Ahad 20 Des.

describe("tempat.detail: Kajian dan Sesi sepekan", () => {
  const t = useSeam1();

  it("mengembalikan Kajian Rutin beserta Sesi-nya dalam pekan ini", async () => {
    const place = await seedPlace(t.db);
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      topic: "Tafsir Ibnu Katsir",
      pattern: { kind: "weekly", days: ["tuesday", "thursday"] },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [fauzan.id],
    });

    const detail = await t.anonymous().place.detail({ id: place.id });

    expect(detail.today).toBe("2026-12-15");
    expect(detail.week.map((p) => p.date)).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    const ustadzFauzan = {
      id: fauzan.id,
      name: "Ahmad Fauzan",
      honorific: "Ustadz",
      gender: "male",
      status: "proposed",
    };
    expect(detail.lectures).toEqual([
      {
        id: lecture.id,
        kind: "recurring",
        title: "Tafsir Juz 'Amma",
        topic: "Tafsir Ibnu Katsir",
        audience: "general",
        livestreamUrl: null,
        notes: null,
        status: "verified",
        pattern: { kind: "weekly", days: ["tuesday", "thursday"] },
        timing: { kind: "fixed", time: "19:30" },
        speakers: [ustadzFauzan],
        occurrences: [
          {
            date: "2026-12-15",
            day: "tuesday",
            startTime: "19:30",
            start: "2026-12-15T12:30:00.000Z",
            estimate: false,
            cancelled: false,
            changed: false,
            speakers: [ustadzFauzan],
            originalSpeakers: null,
            exceptions: [],
          },
          {
            date: "2026-12-17",
            day: "thursday",
            startTime: "19:30",
            start: "2026-12-17T12:30:00.000Z",
            estimate: false,
            cancelled: false,
            changed: false,
            speakers: [ustadzFauzan],
            originalSpeakers: null,
            exceptions: [],
          },
        ],
      },
    ]);
  });

  it("menerapkan Perubahan libur, ganti Pemateri, dan ganti jam pada Sesi-nya saja", async () => {
    const place = await seedPlace(t.db);
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan" });
    const dimas = await seedSpeaker(t.db, { name: "Dimas Pratama", status: "verified" });
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      pattern: { kind: "weekly", days: ["monday", "tuesday", "wednesday", "thursday"] },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [fauzan.id],
    });
    const cancelled = await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-14",
      kind: "cancelled",
      status: "verified",
    });
    const replace = await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-15",
      kind: "speaker_changed",
      speakerIds: [dimas.id],
      status: "proposed",
    });
    const shift = await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-16",
      kind: "time_changed",
      time: "20:00",
      status: "proposed",
    });
    await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-17",
      kind: "cancelled",
      status: "rejected",
    });

    const {
      lectures: [result],
    } = await t.anonymous().place.detail({ id: place.id });

    const [monday, tuesday, wednesday, thursday] = result!.occurrences;
    expect(monday).toMatchObject({
      date: "2026-12-14",
      cancelled: true,
      changed: true,
      exceptions: [{ id: cancelled.id, kind: "cancelled", status: "verified" }],
    });
    expect(tuesday).toMatchObject({
      date: "2026-12-15",
      cancelled: false,
      speakers: [{ id: dimas.id, name: "Dimas Pratama", status: "verified" }],
      originalSpeakers: [{ id: fauzan.id, name: "Ahmad Fauzan" }],
      exceptions: [{ id: replace.id, kind: "speaker_changed", status: "proposed" }],
    });
    expect(wednesday).toMatchObject({
      date: "2026-12-16",
      startTime: "20:00",
      start: "2026-12-16T13:00:00.000Z",
      exceptions: [{ id: shift.id, kind: "time_changed", status: "proposed" }],
    });
    expect(thursday).toMatchObject({
      date: "2026-12-17",
      cancelled: false,
      changed: false,
      startTime: "19:30",
      speakers: [{ id: fauzan.id }],
      originalSpeakers: null,
      exceptions: [],
    });
  });

  it("menampilkan Kajian Usulan dengan statusnya, menyembunyikan yang Ditolak dan Berhenti", async () => {
    const place = await seedPlace(t.db);
    const other = await seedPlace(t.db, { name: "Masjid Lain" });
    const pattern: Pattern = { kind: "weekly", days: ["wednesday"] };
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Usulan Isya",
      status: "proposed",
      pattern,
      timing: { kind: "fixed", time: "19:45" },
    });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Subuh",
      status: "verified",
      pattern,
      timing: { kind: "fixed", time: "05:00" },
    });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Palsu",
      status: "rejected",
      pattern,
    });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Bubar",
      status: "discontinued",
      pattern,
    });
    await seedLecture(t.db, { placeId: other.id, title: "Di Tempat lain", pattern });

    const detail = await t.anonymous().place.detail({ id: place.id });

    expect(detail.lectures.map((k) => [k.title, k.status])).toEqual([
      ["Subuh", "verified"],
      ["Usulan Isya", "proposed"],
    ]);
  });

  it("menghitung pekan lain bila diberi tanggal, termasuk pola bulanan dan Kajian Sekali", async () => {
    const place = await seedPlace(t.db);
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Kitab bulanan",
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [1, 3] },
    });
    await seedLecture(t.db, {
      placeId: place.id,
      title: "Tabligh Akbar",
      kind: "one_off",
      pattern: { kind: "one_off", date: "2027-01-03" },
    });

    const thisWeek = await t.anonymous().place.detail({ id: place.id });
    // Sabtu 19 Des adalah Sabtu ke-3 di bulan Desember.
    expect(thisWeek.lectures.map((k) => [k.title, k.occurrences.map((s) => s.date)])).toEqual([
      ["Kitab bulanan", ["2026-12-19"]],
    ]);

    const nextWeek = await t.anonymous().place.detail({ id: place.id, date: "2027-01-01" });
    expect(nextWeek.week[0]).toEqual({ date: "2026-12-28", day: "monday" });
    expect(nextWeek.today).toBe("2026-12-15");
    expect(
      nextWeek.lectures.map((k) => [k.title, k.kind, k.occurrences.map((s) => s.date)]),
    ).toEqual([
      ["Kitab bulanan", "recurring", ["2027-01-02"]],
      ["Tabligh Akbar", "one_off", ["2027-01-03"]],
    ]);
  });

  it("menentukan hari ini dan pekan menurut zona waktu Tempat", async () => {
    // Ahad 20 Des 23:30 WIB sudah Senin 21 Des 00:30 di Makassar (WITA).
    t.clock.set("2026-12-20T23:30:00+07:00");
    const makassar = await seedPlace(t.db, {
      name: "Masjid Raya Makassar",
      location: { x: 119.4327, y: -5.1477 },
      timeZone: "WITA",
    });
    await seedLecture(t.db, {
      placeId: makassar.id,
      pattern: { kind: "weekly", days: ["monday"] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
    });

    const detail = await t.anonymous().place.detail({ id: makassar.id });

    expect(detail.today).toBe("2026-12-21");
    expect(detail.week[0]!.date).toBe("2026-12-21");
    const [occurrence] = detail.lectures[0]!.occurrences;
    expect(occurrence).toMatchObject({ date: "2026-12-21", estimate: true });
    expect(occurrence!.startTime).toMatch(/^18:/);
  });

  it("mendaftar Pemateri yang mengisi Kajian tampil di Tempat itu, tanpa dobel", async () => {
    const place = await seedPlace(t.db);
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const nurul = await seedSpeaker(t.db, {
      name: "Nurul Aini",
      honorific: "Ustadzah",
      gender: "female",
    });
    const dropped = await seedSpeaker(t.db, { name: "Pemateri Kajian Ditolak" });
    // Kajian bulanan tanpa Sesi pekan ini tetap menyumbang Pemateri-nya.
    await seedLecture(t.db, {
      placeId: place.id,
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [1] },
      speakers: [nurul.id, fauzan.id],
    });
    await seedLecture(t.db, { placeId: place.id, speakers: [fauzan.id] });
    await seedLecture(t.db, { placeId: place.id, status: "rejected", speakers: [dropped.id] });

    const detail = await t.anonymous().place.detail({ id: place.id });

    expect(detail.speakers).toEqual([
      {
        id: fauzan.id,
        name: "Ahmad Fauzan",
        honorific: "Ustadz",
        gender: "male",
        status: "proposed",
      },
      {
        id: nurul.id,
        name: "Nurul Aini",
        honorific: "Ustadzah",
        gender: "female",
        status: "proposed",
      },
    ]);
  });

  it("menyembunyikan Tempat yang Ditolak dengan NOT_FOUND", async () => {
    const rejected = await seedPlace(t.db, { status: "rejected" });

    await expect(t.anonymous().place.detail({ id: rejected.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("menyertakan fasilitas Tempat bila sudah diisi", async () => {
    const full = await seedPlace(t.db, { facilities: ["motorcycle_parking", "womens_area"] });
    const empty = await seedPlace(t.db);

    expect((await t.anonymous().place.detail({ id: full.id })).facilities).toEqual([
      "motorcycle_parking",
      "womens_area",
    ]);
    expect((await t.anonymous().place.detail({ id: empty.id })).facilities).toEqual([]);
  });
});

describe("tempat.detail: jadwal sholat hari ini", () => {
  const t = useSeam1();

  it("memberi jadwal sholat hari ini di Tempat dan menyorot sholat berikutnya", async () => {
    const place = await seedPlace(t.db);

    const { prayer } = await t.anonymous().place.detail({ id: place.id });

    // Acuan Kemenag Jakarta 15 Des 2026: Isya 19:21; jam test 19:00 WIB.
    expect(prayer.today.map((s) => s.prayer)).toEqual(["fajr", "dhuhr", "asr", "maghrib", "isha"]);
    expect(prayer.next).toMatchObject({ prayer: "isha", date: "2026-12-15" });
    expect(prayer.today[4]!.time).toBe(prayer.next.time);
  });

  it("selepas Isya, sholat berikutnya adalah Subuh esok hari", async () => {
    t.clock.set("2026-12-15T21:00:00+07:00");
    const place = await seedPlace(t.db);

    const { prayer } = await t.anonymous().place.detail({ id: place.id });

    expect(prayer.next).toMatchObject({ prayer: "fajr", date: "2026-12-16" });
  });
});
