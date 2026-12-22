import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { seedException, seedLecture, seedPlace, seedSpeaker } from "./support/seed.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB, so the week is Monday 14 to Sunday 20 Dec.

describe("place.detail: nextOccurrenceDate", () => {
  const t = useSeam1();

  it("is the next Occurrence of a monthly Lecture after the returned week", async () => {
    const place = await seedPlace(t.db);
    await seedLecture(t.db, {
      placeId: place.id,
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [2] },
    });

    const thisWeek = await t.anonymous().place.detail({ id: place.id });
    expect(thisWeek.lectures).toEqual([]);
    expect(thisWeek.nextOccurrenceDate).toBe("2027-01-09");

    // Counted from the returned week, not from today.
    const thatWeek = await t.anonymous().place.detail({ id: place.id, date: "2027-01-09" });
    expect(thatWeek.lectures).toHaveLength(1);
    expect(thatWeek.nextOccurrenceDate).toBe("2027-02-13");
  });

  it("finds a One-off Lecture three weeks away", async () => {
    const place = await seedPlace(t.db);
    await seedLecture(t.db, {
      placeId: place.id,
      pattern: { kind: "one_off", date: "2027-01-05" },
    });

    const detail = await t.anonymous().place.detail({ id: place.id });

    expect(detail.nextOccurrenceDate).toBe("2027-01-05");
  });

  it("skips a cancelled Occurrence, but not one whose cancellation was Rejected", async () => {
    const place = await seedPlace(t.db);
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      pattern: { kind: "weekly", days: ["wednesday"] },
    });
    await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-23",
      kind: "cancelled",
    });
    await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2026-12-30",
      kind: "cancelled",
      status: "rejected",
    });

    const detail = await t.anonymous().place.detail({ id: place.id });

    expect(detail.nextOccurrenceDate).toBe("2026-12-30");
  });

  it("is null without an upcoming Occurrence in the 120 days after the week", async () => {
    // The week ends on 20 December; 120 days later is 19 April.
    const empty = await seedPlace(t.db);
    await seedLecture(t.db, {
      placeId: empty.id,
      pattern: { kind: "one_off", date: "2026-12-01" },
    });
    await seedLecture(t.db, {
      placeId: empty.id,
      pattern: { kind: "one_off", date: "2026-12-16" },
    });
    await seedLecture(t.db, {
      placeId: empty.id,
      pattern: { kind: "one_off", date: "2027-04-20" },
    });
    await seedLecture(t.db, { placeId: empty.id, status: "discontinued" });
    const lastDay = await seedPlace(t.db);
    await seedLecture(t.db, {
      placeId: lastDay.id,
      pattern: { kind: "one_off", date: "2027-04-19" },
    });

    expect((await t.anonymous().place.detail({ id: empty.id })).nextOccurrenceDate).toBeNull();
    expect((await t.anonymous().place.detail({ id: lastDay.id })).nextOccurrenceDate).toBe(
      "2027-04-19",
    );
  });

  it("keeps today's date and prayer times when another week is requested", async () => {
    const place = await seedPlace(t.db);

    const thisWeek = await t.anonymous().place.detail({ id: place.id });
    const otherWeek = await t.anonymous().place.detail({ id: place.id, date: "2027-02-10" });

    expect(otherWeek.week[0]!.date).toBe("2027-02-08");
    expect(otherWeek.today).toBe("2026-12-15");
    expect(otherWeek.prayer).toEqual(thisWeek.prayer);
  });
});

describe("speaker.profile: nextOccurrenceDate", () => {
  const t = useSeam1();

  it("is the first Occurrence of any of their Lectures after the returned week", async () => {
    const speaker = await seedSpeaker(t.db);
    const [first, second] = [await seedPlace(t.db), await seedPlace(t.db)];
    await seedLecture(t.db, {
      placeId: first.id,
      pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [2] },
      speakers: [speaker.id],
    });
    await seedLecture(t.db, {
      placeId: second.id,
      pattern: { kind: "one_off", date: "2027-01-05" },
      speakers: [speaker.id],
    });
    // Someone else's Lecture does not count.
    await seedLecture(t.db, { placeId: first.id });

    const thisWeek = await t.anonymous().speaker.profile({ id: speaker.id });
    expect(thisWeek.lectures).toEqual([]);
    expect(thisWeek.nextOccurrenceDate).toBe("2027-01-05");

    const thatWeek = await t.anonymous().speaker.profile({ id: speaker.id, date: "2027-01-05" });
    expect(thatWeek.lectures).toHaveLength(2);
    expect(thatWeek.nextOccurrenceDate).toBe("2027-02-13");
  });

  it("includes an Occurrence they take over, and only that one", async () => {
    const speaker = await seedSpeaker(t.db);
    const regular = await seedSpeaker(t.db, { name: "Dimas Pratama" });
    const place = await seedPlace(t.db);
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      pattern: { kind: "weekly", days: ["thursday"] },
      speakers: [regular.id],
    });
    await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2027-01-07",
      kind: "speaker_changed",
      speakerIds: [speaker.id],
    });

    const thisWeek = await t.anonymous().speaker.profile({ id: speaker.id });
    expect(thisWeek.lectures).toEqual([]);
    expect(thisWeek.nextOccurrenceDate).toBe("2027-01-07");

    const thatWeek = await t.anonymous().speaker.profile({ id: speaker.id, date: "2027-01-07" });
    expect(thatWeek.lectures.map((entry) => entry.id)).toEqual([lecture.id]);
    expect(thatWeek.nextOccurrenceDate).toBeNull();
  });

  it("includes an Occurrence they are replaced in, which the list shows too", async () => {
    const speaker = await seedSpeaker(t.db);
    const substitute = await seedSpeaker(t.db, { name: "Dimas Pratama" });
    const place = await seedPlace(t.db);
    const lecture = await seedLecture(t.db, {
      placeId: place.id,
      pattern: { kind: "one_off", date: "2027-01-05" },
      speakers: [speaker.id],
    });
    await seedException(t.db, {
      lectureId: lecture.id,
      occurrenceDate: "2027-01-05",
      kind: "speaker_changed",
      speakerIds: [substitute.id],
    });

    const profile = await t.anonymous().speaker.profile({ id: speaker.id });

    expect(profile.nextOccurrenceDate).toBe("2027-01-05");
  });

  it("skips a cancelled Occurrence and is null when nothing is upcoming", async () => {
    const speaker = await seedSpeaker(t.db);
    const place = await seedPlace(t.db);
    const oneOff = await seedLecture(t.db, {
      placeId: place.id,
      pattern: { kind: "one_off", date: "2027-01-05" },
      speakers: [speaker.id],
    });
    await seedException(t.db, {
      lectureId: oneOff.id,
      occurrenceDate: "2027-01-05",
      kind: "cancelled",
    });

    const profile = await t.anonymous().speaker.profile({ id: speaker.id });

    expect(profile.nextOccurrenceDate).toBeNull();
  });
});
