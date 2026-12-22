import type { Pattern } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedException, seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB, so the week is Monday 14 to Sunday 20 Dec.

describe("place.detail: Lectures and a week of Occurrences", () => {
  const t = useSeam1();

  it("returns a Recurring Lecture with its Occurrences this week", async () => {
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
    expect(detail.week.map((weekDay) => weekDay.date)).toEqual([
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
        revision: 0,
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

  it("applies cancellation, speaker change and time change Exceptions to their own Occurrence only", async () => {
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

  it("shows Proposed Lectures with their status, hides Rejected and Discontinued ones", async () => {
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

    expect(detail.lectures.map((lecture) => [lecture.title, lecture.status])).toEqual([
      ["Subuh", "verified"],
      ["Usulan Isya", "proposed"],
    ]);
  });

  it("computes another week when given a date, including monthly patterns and One-off Lectures", async () => {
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
    // Saturday 19 Dec is the 3rd Saturday of December.
    expect(
      thisWeek.lectures.map((lecture) => [
        lecture.title,
        lecture.occurrences.map((occurrence) => occurrence.date),
      ]),
    ).toEqual([["Kitab bulanan", ["2026-12-19"]]]);

    const nextWeek = await t.anonymous().place.detail({ id: place.id, date: "2027-01-01" });
    expect(nextWeek.week[0]).toEqual({ date: "2026-12-28", day: "monday" });
    expect(nextWeek.today).toBe("2026-12-15");
    expect(
      nextWeek.lectures.map((lecture) => [
        lecture.title,
        lecture.kind,
        lecture.occurrences.map((occurrence) => occurrence.date),
      ]),
    ).toEqual([
      ["Kitab bulanan", "recurring", ["2027-01-02"]],
      ["Tabligh Akbar", "one_off", ["2027-01-03"]],
    ]);
  });

  it("decides today and the week by the Place's time zone", async () => {
    // Sunday 20 Dec 23:30 WIB is already Monday 21 Dec 00:30 in Makassar (WITA).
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

  it("lists the Speakers of visible Lectures at that Place, without duplicates", async () => {
    const place = await seedPlace(t.db);
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const nurul = await seedSpeaker(t.db, {
      name: "Nurul Aini",
      honorific: "Ustadzah",
      gender: "female",
    });
    const dropped = await seedSpeaker(t.db, { name: "Pemateri Kajian Ditolak" });
    // A monthly Lecture with no Occurrence this week still contributes its Speakers.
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

  it("hides a Rejected Place with NOT_FOUND", async () => {
    const rejected = await seedPlace(t.db, { status: "rejected" });

    await expect(t.anonymous().place.detail({ id: rejected.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("includes the Place's facilities when filled in", async () => {
    const full = await seedPlace(t.db, { facilities: ["motorcycle_parking", "womens_area"] });
    const empty = await seedPlace(t.db);

    expect((await t.anonymous().place.detail({ id: full.id })).facilities).toEqual([
      "motorcycle_parking",
      "womens_area",
    ]);
    expect((await t.anonymous().place.detail({ id: empty.id })).facilities).toEqual([]);
  });
});

describe("place.detail: today's prayer times", () => {
  const t = useSeam1();

  it("gives today's prayer times at the Place and highlights the next prayer", async () => {
    const place = await seedPlace(t.db);

    const { prayer } = await t.anonymous().place.detail({ id: place.id });

    // Kemenag reference for Jakarta, 15 Dec 2026: Isha 19:21; test clock 19:00 WIB.
    expect(prayer.today.map((prayerTime) => prayerTime.prayer)).toEqual([
      "fajr",
      "dhuhr",
      "asr",
      "maghrib",
      "isha",
    ]);
    expect(prayer.next).toMatchObject({ prayer: "isha", date: "2026-12-15" });
    expect(prayer.today[4]!.time).toBe(prayer.next.time);
  });

  it("after Isha, the next prayer is tomorrow's Fajr", async () => {
    t.clock.set("2026-12-15T21:00:00+07:00");
    const place = await seedPlace(t.db);

    const { prayer } = await t.anonymous().place.detail({ id: place.id });

    expect(prayer.next).toMatchObject({ prayer: "fajr", date: "2026-12-16" });
  });
});
