import { buildMyLectures } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedException, seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB, week of Monday 14 to Sunday 20 Dec.

describe("myLectures.offline: data to build My Lectures on the client while offline", () => {
  const t = useSeam1();

  async function seedSample() {
    const istiqlal = await seedPlace(t.db, { name: "Istiqlal" });
    const cutMeutia = await seedPlace(t.db, {
      name: "Cut Meutia",
      location: { x: 106.8335, y: -6.1867 },
    });
    const fauzan = await seedSpeaker(t.db, { name: "Ahmad Fauzan" });
    const rizal = await seedSpeaker(t.db, { name: "Rizal Maulana" });
    const fajr = await seedLecture(t.db, {
      placeId: istiqlal.id,
      title: "Riyadhus Shalihin",
      pattern: { kind: "weekly", days: ["tuesday", "friday"] },
      timing: { kind: "after_prayer", prayer: "fajr" },
      speakers: [rizal.id],
    });
    const tafsir = await seedLecture(t.db, {
      placeId: istiqlal.id,
      title: "Tafsir Juz 'Amma",
      pattern: { kind: "weekly", days: ["thursday"] },
      timing: { kind: "fixed", time: "19:30" },
    });
    await seedLecture(t.db, {
      placeId: cutMeutia.id,
      title: "Sirah Nabawiyah",
      pattern: { kind: "monthly", day: "wednesday", weeksOfMonth: [3, 4] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
      speakers: [fauzan.id],
    });
    const kahfi = await seedLecture(t.db, {
      placeId: cutMeutia.id,
      title: "Tadabbur Al-Kahfi",
      pattern: { kind: "weekly", days: ["saturday"] },
      timing: { kind: "fixed", time: "09:00" },
      speakers: [rizal.id],
    });
    await seedException(t.db, {
      lectureId: tafsir.id,
      occurrenceDate: "2026-12-17",
      kind: "cancelled",
    });
    await seedException(t.db, {
      lectureId: tafsir.id,
      occurrenceDate: "2026-12-24",
      kind: "time_changed",
      time: "20:00",
      status: "verified",
    });
    await seedException(t.db, {
      lectureId: kahfi.id,
      occurrenceDate: "2026-12-26",
      kind: "speaker_changed",
      speakerIds: [fauzan.id],
    });
    await seedException(t.db, {
      lectureId: kahfi.id,
      occurrenceDate: "2026-12-19",
      kind: "cancelled",
      status: "rejected",
    });
    return { istiqlal, fauzan, fajr };
  }

  it("rebuilt with the schedule module, the result matches myLectures.week", async () => {
    const { istiqlal, fauzan, fajr } = await seedSample();
    const aisyah = t.user();
    await aisyah.follow.add({ kind: "place", id: istiqlal.id });
    await aisyah.follow.add({ kind: "speaker", id: fauzan.id });
    await aisyah.attendance.record({ lectureId: fajr.id, date: "2026-12-15" });

    const data = await aisyah.myLectures.offline();

    for (const date of [undefined, "2026-12-22", "2026-12-29", "2027-01-05"]) {
      expect(buildMyLectures(data, { nowInstant: t.clock.now(), date })).toEqual(
        await aisyah.myLectures.week(date ? { date } : {}),
      );
    }
  });

  it("holds four weeks starting this week's Monday, for that User only", async () => {
    const { istiqlal, fajr } = await seedSample();
    const aisyah = t.user();
    await aisyah.follow.add({ kind: "place", id: istiqlal.id });
    const other = t.user();
    await other.attendance.record({ lectureId: fajr.id, date: "2026-12-15" });

    const data = await aisyah.myLectures.offline();

    expect(data.userId).toBe((await aisyah.profile.me())!.id);
    expect(data.range).toEqual({ from: "2026-12-14", until: "2027-01-10" });
    expect(data.createdAt).toBe("2026-12-15T12:00:00.000Z");
    expect(data.followedPlaces).toEqual([istiqlal.id]);
    expect(data.followedSpeakers).toEqual([]);
    expect(data.attended).toEqual([]);
    expect(data.lectures.map((lecture) => lecture.lecture.title).toSorted()).toEqual([
      "Riyadhus Shalihin",
      "Tafsir Juz 'Amma",
    ]);
  });

  it("requires login", async () => {
    await expect(t.anonymous().myLectures.offline()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
