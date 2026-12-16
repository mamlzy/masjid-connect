import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedException, seedPlace } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB.

async function tuesdayThursdayLecture(t: ReturnType<typeof useSeam1>) {
  const place = await seedPlace(t.db, { name: "Istiqlal" });
  return seedLecture(t.db, {
    placeId: place.id,
    title: "Tafsir Juz 'Amma",
    pattern: { kind: "weekly", days: ["monday", "tuesday", "thursday"] },
    timing: { kind: "fixed", time: "19:30" },
  });
}

describe("attendance: record and cancel", () => {
  const t = useSeam1();

  it("is rejected for an Occurrence that has not started, allowed once it has", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    const aisyah = t.user();

    // Next Thursday, and Tuesday 19:30 while the clock is only at 19:00.
    await expect(
      aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-17" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-15" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await aisyah.attendance.history()).toEqual([]);

    t.clock.set("2026-12-15T19:45:00+07:00"); // Occurrence in progress
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-15" });
    expect((await aisyah.attendance.history()).map((attendance) => attendance.date)).toEqual([
      "2026-12-15",
    ]);
  });

  it("can be recorded for a past Occurrence, shows in My Lectures, then cancelled", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    const aisyah = t.user();
    await aisyah.follow.add({ kind: "place", id: lecture.placeId });

    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" });
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" }); // twice: still one

    expect(await aisyah.attendance.history()).toEqual([
      {
        date: "2026-12-14",
        lecture: { id: lecture.id, title: "Tafsir Juz 'Amma" },
        place: { id: lecture.placeId, name: "Istiqlal" },
        recordedAt: "2026-12-15T12:00:00.000Z",
      },
    ]);
    const attendInMyLectures = async () =>
      (await aisyah.myLectures.week({})).days
        .flatMap((day) => day.groups.flatMap((group) => group.occurrences))
        .filter((occurrence) => occurrence.attended)
        .map((occurrence) => occurrence.occurrence.date);
    expect(await attendInMyLectures()).toEqual(["2026-12-14"]);

    await aisyah.attendance.cancel({ lectureId: lecture.id, date: "2026-12-14" });
    expect(await aisyah.attendance.history()).toEqual([]);
    expect(await attendInMyLectures()).toEqual([]);
  });

  it("history is ordered from the latest Occurrence", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    const aisyah = t.user();

    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-08" });
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" });
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-10" });

    expect((await aisyah.attendance.history()).map((attendance) => attendance.date)).toEqual([
      "2026-12-14",
      "2026-12-10",
      "2026-12-08",
    ]);
  });

  it("is rejected for a date with no Occurrence or a cancelled Occurrence", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-14",
      kind: "cancelled",
    });
    const aisyah = t.user();

    await expect(
      aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-13" }), // Sunday
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects a Lecture that does not exist", async () => {
    await expect(
      t.user().attendance.record({
        lectureId: "00000000-0000-4000-8000-000000000000",
        date: "2026-12-14",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("attendance: history only for its owner", () => {
  const t = useSeam1();

  it("other Users and anonymous visitors do not see someone else's Attendance", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    const aisyah = t.user();
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" });

    expect(await t.user().attendance.history()).toEqual([]);
    await expect(t.anonymous().attendance.history()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(
      t.anonymous().attendance.record({ lectureId: lecture.id, date: "2026-12-14" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(await aisyah.attendance.history()).toHaveLength(1);
  });

  it("cancelling only removes your own Attendance", async () => {
    const lecture = await tuesdayThursdayLecture(t);
    const aisyah = t.user();
    await aisyah.attendance.record({ lectureId: lecture.id, date: "2026-12-14" });

    await t.user().attendance.cancel({ lectureId: lecture.id, date: "2026-12-14" });

    expect(await aisyah.attendance.history()).toHaveLength(1);
  });
});
