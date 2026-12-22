import type { Pattern, LectureTiming } from "@workspace/schedule";
import { describe, expect, it } from "vitest";

import { fakeUser } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { seedLecture, seedSpeaker, seedPlace } from "./support/seed.ts";
import { createTestUser } from "./support/test-user.ts";

// Default test clock: Tuesday 2026-12-15 19:00 WIB. Isha in Jakarta that day is ~19:05, so
// "ba'da Isya" is estimated at ~19:20.

type TestCase = [
  string,
  { pattern: Pattern; timing: LectureTiming },
  { pattern: Pattern; timing: LectureTiming },
  boolean,
];

const tuesday1930: { pattern: Pattern; timing: LectureTiming } = {
  pattern: { kind: "weekly", days: ["tuesday"] },
  timing: { kind: "fixed", time: "19:30" },
};

/** Pattern/timing as `lectures` columns, for arranging rows directly. */
const column = (schedule: { pattern: Pattern; timing: LectureTiming }) => ({
  pattern: schedule.pattern,
  timing: schedule.timing,
});

const testCase: TestCase[] = [
  [
    "overlapping days, times 15 minutes apart",
    tuesday1930,
    {
      pattern: { kind: "weekly", days: ["monday", "tuesday"] },
      timing: { kind: "fixed", time: "19:45" },
    },
    true,
  ],
  [
    "times exactly 30 minutes apart",
    tuesday1930,
    { ...tuesday1930, timing: { kind: "fixed", time: "20:00" } },
    true,
  ],
  [
    "times 31 minutes apart",
    tuesday1930,
    { ...tuesday1930, timing: { kind: "fixed", time: "20:01" } },
    false,
  ],
  [
    "days do not overlap",
    tuesday1930,
    { ...tuesday1930, pattern: { kind: "weekly", days: ["wednesday"] } },
    false,
  ],
  [
    "after the same prayer",
    { ...tuesday1930, timing: { kind: "after_prayer", prayer: "maghrib" } },
    { ...tuesday1930, timing: { kind: "after_prayer", prayer: "maghrib" } },
    true,
  ],
  [
    "after different prayers",
    { ...tuesday1930, timing: { kind: "after_prayer", prayer: "maghrib" } },
    { ...tuesday1930, timing: { kind: "after_prayer", prayer: "isha" } },
    false,
  ],
  [
    "fixed time close to the after-Isha estimate",
    { ...tuesday1930, timing: { kind: "after_prayer", prayer: "isha" } },
    tuesday1930,
    true,
  ],
  [
    "fixed time far from the after-Maghrib estimate",
    { ...tuesday1930, timing: { kind: "after_prayer", prayer: "maghrib" } },
    { ...tuesday1930, timing: { kind: "fixed", time: "20:00" } },
    false,
  ],
  [
    "monthly on a day the weekly one already covers",
    tuesday1930,
    { ...tuesday1930, pattern: { kind: "monthly", day: "tuesday", weeksOfMonth: [2] } },
    true,
  ],
  [
    "monthly with overlapping Nth weeks",
    { ...tuesday1930, pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [1, 3] } },
    { ...tuesday1930, pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [3] } },
    true,
  ],
  [
    "monthly with different Nth weeks",
    { ...tuesday1930, pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [1, 3] } },
    { ...tuesday1930, pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [2, 4] } },
    false,
  ],
  [
    "One-off on the day of a Recurring Lecture",
    tuesday1930,
    { ...tuesday1930, pattern: { kind: "one_off", date: "2026-12-22" } },
    true,
  ],
  [
    "One-off in the Nth week of a monthly Lecture",
    { ...tuesday1930, pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [3] } },
    { ...tuesday1930, pattern: { kind: "one_off", date: "2026-12-19" } },
    true,
  ],
  [
    "One-off outside the Nth week of a monthly Lecture",
    { ...tuesday1930, pattern: { kind: "monthly", day: "saturday", weeksOfMonth: [1] } },
    { ...tuesday1930, pattern: { kind: "one_off", date: "2026-12-19" } },
    false,
  ],
  [
    "One-off on the same date",
    { ...tuesday1930, pattern: { kind: "one_off", date: "2026-12-27" } },
    { ...tuesday1930, pattern: { kind: "one_off", date: "2026-12-27" } },
    true,
  ],
  [
    "One-off on different dates",
    { ...tuesday1930, pattern: { kind: "one_off", date: "2026-12-27" } },
    { ...tuesday1930, pattern: { kind: "one_off", date: "2027-01-03" } },
    false,
  ],
];

describe("lecture.checkDuplicates", () => {
  const t = useSeam1();

  it.each(testCase)("%s", async (_, exists, proposal, duplicates) => {
    const place = await seedPlace(t.db);
    const old = await seedLecture(t.db, {
      placeId: place.id,
      status: "proposed",
      ...column(exists),
    });

    const result = await t.user().lecture.checkDuplicates({ placeId: place.id, ...proposal });

    expect(result.map((lecture) => lecture.id)).toEqual(duplicates ? [old.id] : []);
  });

  it("only compares Lectures at the same Place that are still visible", async () => {
    const place = await seedPlace(t.db);
    const other = await seedPlace(t.db, { name: "Masjid Lain" });
    await seedLecture(t.db, { placeId: other.id, ...column(tuesday1930) });
    await seedLecture(t.db, { placeId: place.id, status: "rejected", ...column(tuesday1930) });
    await seedLecture(t.db, { placeId: place.id, status: "discontinued", ...column(tuesday1930) });

    expect(await t.user().lecture.checkDuplicates({ placeId: place.id, ...tuesday1930 })).toEqual(
      [],
    );
  });

  it("Proposals from On Hold accounts are not treated as duplicates", async () => {
    const place = await seedPlace(t.db);
    const onHold = fakeUser({ onHold: true });
    await createTestUser(t.db, onHold);
    await seedLecture(t.db, {
      placeId: place.id,
      status: "proposed",
      proposerId: onHold.id,
      ...column(tuesday1930),
    });

    expect(await t.user().lecture.checkDuplicates({ placeId: place.id, ...tuesday1930 })).toEqual(
      [],
    );
  });

  it("returns a summary of similar Lectures to offer for Confirmation", async () => {
    const place = await seedPlace(t.db);
    const ustadz = await seedSpeaker(t.db, { name: "Ahmad Fauzan", honorific: "Ustadz" });
    const old = await seedLecture(t.db, {
      placeId: place.id,
      title: "Tafsir Juz 'Amma",
      status: "proposed",
      speakers: [ustadz.id],
      ...column(tuesday1930),
    });

    expect(await t.user().lecture.checkDuplicates({ placeId: place.id, ...tuesday1930 })).toEqual([
      {
        id: old.id,
        kind: "recurring",
        title: "Tafsir Juz 'Amma",
        status: "proposed",
        revision: 0,
        pattern: tuesday1930.pattern,
        timing: tuesday1930.timing,
        speakers: [
          {
            id: ustadz.id,
            name: "Ahmad Fauzan",
            honorific: "Ustadz",
            gender: "male",
            status: "proposed",
          },
        ],
      },
    ]);
  });
});

describe("lecture.propose: duplicates", () => {
  const t = useSeam1();

  it("does not create a new entry when a similar Lecture exists, unless the User says it is different", async () => {
    const place = await seedPlace(t.db);
    const old = await seedLecture(t.db, {
      placeId: place.id,
      status: "proposed",
      ...column(tuesday1930),
    });
    const user = t.user();
    const proposal = { placeId: place.id, title: "Kajian Selasa", speakers: [], ...tuesday1930 };

    const first = await user.lecture.propose(proposal);
    expect(first).toMatchObject({ result: "duplicate", duplicates: [{ id: old.id }] });
    expect((await t.anonymous().place.detail({ id: place.id })).lectures).toHaveLength(1);

    const second = await user.lecture.propose({ ...proposal, notDuplicate: true });
    expect(second.result).toBe("created");
    expect((await t.anonymous().place.detail({ id: place.id })).lectures).toHaveLength(2);
  });
});
