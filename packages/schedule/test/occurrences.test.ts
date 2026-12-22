import { describe, expect, it } from "vitest";

import {
  computeOccurrences,
  nextOccurrenceDate,
  prayerSchedule,
  type Lecture,
  type Exception,
  type SchedulePlace,
} from "../src/index.ts";

const BANDUNG_MOSQUE: SchedulePlace = { lat: -6.9218, lng: 107.6071, timeZone: "WIB" };

function lecture(overrides: Partial<Lecture<string>> = {}): Lecture<string> {
  return {
    pattern: { kind: "weekly", days: ["tuesday"] },
    timing: { kind: "fixed", time: "19:30" },
    speakers: ["ust-a"],
    ...overrides,
  };
}

describe("computeOccurrences: weekly pattern", () => {
  it.each([
    {
      testCase: "one day: Tuesdays in December 2026",
      days: ["tuesday"] as const,
      from: "2026-12-01",
      until: "2026-12-31",
      dates: ["2026-12-01", "2026-12-08", "2026-12-15", "2026-12-22", "2026-12-29"],
    },
    {
      testCase: "several days a week, in date order",
      days: ["thursday", "monday"] as const,
      from: "2026-12-14",
      until: "2026-12-20",
      dates: ["2026-12-14", "2026-12-17"],
    },
    {
      testCase: "Sundays at the range boundaries are included",
      days: ["sunday"] as const,
      from: "2026-12-13",
      until: "2026-12-20",
      dates: ["2026-12-13", "2026-12-20"],
    },
    {
      testCase: "a range across the new year",
      days: ["friday"] as const,
      from: "2026-12-28",
      until: "2027-01-10",
      dates: ["2027-01-01", "2027-01-08"],
    },
    {
      testCase: "no such day in the range",
      days: ["wednesday"] as const,
      from: "2026-12-17",
      until: "2026-12-22",
      dates: [],
    },
  ])("$testCase", ({ days, from, until, dates }) => {
    const occurrences = computeOccurrences({
      lecture: lecture({ pattern: { kind: "weekly", days: [...days] } }),
      place: BANDUNG_MOSQUE,
      range: { from, until },
    });
    expect(occurrences.map((occurrence) => occurrence.date)).toEqual(dates);
  });

  it("a fixed-time Occurrence uses Place local time and is not marked as an estimate", () => {
    const [occurrence] = computeOccurrences({
      lecture: lecture(),
      place: BANDUNG_MOSQUE,
      range: { from: "2026-12-15", until: "2026-12-15" },
    });
    expect(occurrence).toMatchObject({
      date: "2026-12-15",
      day: "tuesday",
      startTime: "19:30",
      estimate: false,
      speakers: ["ust-a"],
      cancelled: false,
    });
    expect(occurrence?.start.toISOString()).toBe("2026-12-15T12:30:00.000Z");
  });
});

describe("computeOccurrences: monthly Nth-week pattern", () => {
  it.each([
    {
      testCase: "1st and 3rd Saturday (December 2026)",
      day: "saturday" as const,
      weeksOfMonth: [1, 3],
      from: "2026-12-01",
      until: "2026-12-31",
      dates: ["2026-12-05", "2026-12-19"],
    },
    {
      // 1 December 2026 is a Tuesday, so the first Monday is the 7th,
      // not the Monday in the calendar's "first week".
      testCase: "the Nth occurrence of that day, not the calendar's Nth row",
      day: "monday" as const,
      weeksOfMonth: [1],
      from: "2026-12-01",
      until: "2026-12-31",
      dates: ["2026-12-07"],
    },
    {
      testCase: "5th week only in months with 5 occurrences",
      day: "tuesday" as const,
      weeksOfMonth: [5],
      from: "2026-12-01",
      until: "2027-03-31",
      // 5th Tuesday: December 2026 (29) and March 2027 (30). January and February 2027 have none.
      dates: ["2026-12-29", "2027-03-30"],
    },
    {
      testCase: "a mid-month range still counts from the start of the month",
      day: "sunday" as const,
      weeksOfMonth: [2, 4],
      from: "2026-12-10",
      until: "2027-01-15",
      dates: ["2026-12-13", "2026-12-27", "2027-01-10"],
    },
  ])("$testCase", ({ day, weeksOfMonth, from, until, dates }) => {
    const occurrences = computeOccurrences({
      lecture: lecture({ pattern: { kind: "monthly", day, weeksOfMonth } }),
      place: BANDUNG_MOSQUE,
      range: { from, until },
    });
    expect(occurrences.map((occurrence) => occurrence.date)).toEqual(dates);
  });
});

describe("computeOccurrences: One-off Lecture", () => {
  it.each([
    {
      testCase: "date inside the range",
      from: "2026-12-01",
      until: "2026-12-31",
      dates: ["2026-12-20"],
    },
    {
      testCase: "date at the end of the range",
      from: "2026-12-20",
      until: "2026-12-20",
      dates: ["2026-12-20"],
    },
    { testCase: "date outside the range", from: "2026-12-21", until: "2027-01-31", dates: [] },
  ])("$testCase", ({ from, until, dates }) => {
    const occurrences = computeOccurrences({
      lecture: lecture({ pattern: { kind: "one_off", date: "2026-12-20" } }),
      place: BANDUNG_MOSQUE,
      range: { from, until },
    });
    expect(occurrences.map((occurrence) => occurrence.date)).toEqual(dates);
  });
});

describe("computeOccurrences: Exceptions", () => {
  const DECEMBER_WEEK_3 = { from: "2026-12-14", until: "2026-12-31" };
  const TUESDAY_RECURRING = lecture({
    pattern: { kind: "weekly", days: ["tuesday"] },
    timing: { kind: "fixed", time: "19:30" },
    speakers: ["ust-a", "ust-b"],
  });

  function occurrenceWith(exceptions: Exception<string>[]) {
    return computeOccurrences({
      lecture: TUESDAY_RECURRING,
      exceptions,
      place: BANDUNG_MOSQUE,
      range: DECEMBER_WEEK_3,
    });
  }

  it("without Exceptions every Occurrence runs as usual", () => {
    const occurrences = occurrenceWith([]);
    expect(
      occurrences.map((occurrence) => [occurrence.date, occurrence.cancelled, occurrence.changed]),
    ).toEqual([
      ["2026-12-15", false, false],
      ["2026-12-22", false, false],
      ["2026-12-29", false, false],
    ]);
  });

  it.each([
    {
      testCase: "cancellation only marks that Occurrence",
      exceptions: [{ date: "2026-12-22", kind: "cancelled" }] satisfies Exception<string>[],
      expected: {
        cancelled: true,
        changed: true,
        startTime: "19:30",
        speakers: ["ust-a", "ust-b"],
      },
    },
    {
      testCase: "a speaker change replaces the effective Speakers and keeps the original Speakers",
      exceptions: [
        { date: "2026-12-22", kind: "speaker_changed", speakers: ["ust-c"] },
      ] satisfies Exception<string>[],
      expected: {
        cancelled: false,
        changed: true,
        startTime: "19:30",
        speakers: ["ust-c"],
        originalSpeakers: ["ust-a", "ust-b"],
      },
    },
    {
      testCase: "a time change replaces that Occurrence's time",
      exceptions: [
        { date: "2026-12-22", kind: "time_changed", time: "20:00" },
      ] satisfies Exception<string>[],
      expected: {
        cancelled: false,
        changed: true,
        startTime: "20:00",
        speakers: ["ust-a", "ust-b"],
      },
    },
    {
      testCase: "a speaker change and a time change on the same Occurrence",
      exceptions: [
        { date: "2026-12-22", kind: "time_changed", time: "16:00" },
        { date: "2026-12-22", kind: "speaker_changed", speakers: [] },
      ] satisfies Exception<string>[],
      expected: { cancelled: false, changed: true, startTime: "16:00", speakers: [] },
    },
  ])("$testCase", ({ exceptions, expected }) => {
    const [before, occurrence, after] = occurrenceWith(exceptions);
    expect(occurrence).toMatchObject({ date: "2026-12-22", ...expected });
    expect(occurrence?.exceptions).toEqual(exceptions);
    for (const other of [before, after]) {
      expect(other).toMatchObject({
        cancelled: false,
        changed: false,
        startTime: "19:30",
        speakers: ["ust-a", "ust-b"],
        exceptions: [],
      });
    }
  });

  it("a time change also shifts the absolute start time", () => {
    const occurrences = occurrenceWith([
      { date: "2026-12-22", kind: "time_changed", time: "20:00" },
    ]);
    expect(occurrences[1]?.start.toISOString()).toBe("2026-12-22T13:00:00.000Z");
  });

  it("an Exception on a date without an Occurrence is ignored", () => {
    const occurrences = occurrenceWith([{ date: "2026-12-23", kind: "cancelled" }]);
    expect(occurrences.every((occurrence) => !occurrence.cancelled && !occurrence.changed)).toBe(
      true,
    );
  });

  it("extra fields on an Exception (e.g. status) are returned too", () => {
    const exception = { date: "2026-12-29", kind: "cancelled", status: "proposed" } as const;
    const occurrences = computeOccurrences({
      lecture: TUESDAY_RECURRING,
      exceptions: [exception],
      place: BANDUNG_MOSQUE,
      range: DECEMBER_WEEK_3,
    });
    expect(occurrences[2]?.exceptions[0]?.status).toBe("proposed");
  });
});

describe("computeOccurrences: ba'da sholat", () => {
  const CITIES = {
    Bandung: { lat: -6.9147, lng: 107.6098, timeZone: "WIB" },
    Makassar: { lat: -5.1477, lng: 119.4327, timeZone: "WITA" },
    Jayapura: { lat: -2.5337, lng: 140.7181, timeZone: "WIT" },
  } satisfies Record<string, SchedulePlace>;

  // Kemenag reference for 2026-12-15 (see prayer-times.test.ts) + 15 minutes.
  it.each([
    { city: "Bandung", prayer: "maghrib", kemenagPlus15: "18:23", tolerance: 6 },
    { city: "Makassar", prayer: "maghrib", kemenagPlus15: "18:28", tolerance: 3 },
    { city: "Makassar", prayer: "isha", kemenagPlus15: "19:43", tolerance: 3 },
    { city: "Jayapura", prayer: "fajr", kemenagPlus15: "04:17", tolerance: 3 },
    { city: "Jayapura", prayer: "asr", kemenagPlus15: "15:16", tolerance: 3 },
  ] as const)(
    "ba'da $prayer in $city = prayer time + 15 minutes, marked as an estimate",
    ({ city, prayer, kemenagPlus15, tolerance }) => {
      const place = CITIES[city];
      const [occurrence] = computeOccurrences({
        lecture: lecture({ timing: { kind: "after_prayer", prayer } }),
        place,
        range: { from: "2026-12-15", until: "2026-12-15" },
      });
      const prayerTime = prayerSchedule(place, "2026-12-15")[prayer].at;

      expect(occurrence?.estimate).toBe(true);
      expect(occurrence?.start.getTime()).toBe(prayerTime.getTime() + 15 * 60_000);
      expect(Math.abs(minutes(occurrence!.startTime) - minutes(kemenagPlus15))).toBeLessThanOrEqual(
        tolerance,
      );
    },
  );

  it("the ba'da estimate shifts with the date", () => {
    const occurrences = computeOccurrences({
      lecture: lecture({
        pattern: { kind: "weekly", days: ["monday"] },
        timing: { kind: "after_prayer", prayer: "maghrib" },
      }),
      place: CITIES.Makassar,
      range: { from: "2026-06-01", until: "2026-12-31" },
    });
    const time = new Set(occurrences.map((occurrence) => occurrence.startTime));
    expect(time.size).toBeGreaterThan(5);
  });

  it("a time change on a ba'da Lecture becomes a fixed time, not an estimate", () => {
    const [occurrence] = computeOccurrences({
      lecture: lecture({ timing: { kind: "after_prayer", prayer: "isha" } }),
      exceptions: [{ date: "2026-12-15", kind: "time_changed", time: "20:00" }],
      place: CITIES.Makassar,
      range: { from: "2026-12-15", until: "2026-12-15" },
    });
    expect(occurrence).toMatchObject({ startTime: "20:00", estimate: false });
    expect(occurrence?.start.toISOString()).toBe("2026-12-15T12:00:00.000Z");
  });
});

function minutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h! * 60 + m!;
}

describe("nextOccurrenceDate", () => {
  const place = BANDUNG_MOSQUE;
  const oneOff = (date: string) => ({
    lecture: lecture({ pattern: { kind: "one_off", date } }),
    place,
  });

  it.each([
    {
      testCase: "the earliest of several Lectures",
      dates: ["2027-01-09", "2027-01-05"],
      next: "2027-01-05",
    },
    { testCase: "the day itself does not count", dates: ["2026-12-20"], next: null },
    { testCase: "the day after counts", dates: ["2026-12-21"], next: "2026-12-21" },
    { testCase: "120 days ahead counts", dates: ["2027-04-19"], next: "2027-04-19" },
    { testCase: "121 days ahead does not", dates: ["2027-04-20"], next: null },
    { testCase: "no Lectures", dates: [], next: null },
  ])("$testCase", ({ dates, next }) => {
    expect(nextOccurrenceDate({ lectures: dates.map(oneOff), after: "2026-12-20" })).toBe(next);
  });

  it("skips cancelled Occurrences and those `counts` leaves out", () => {
    const next = nextOccurrenceDate<string>({
      lectures: [
        {
          lecture: lecture(),
          place,
          exceptions: [
            { date: "2026-12-22", kind: "cancelled" },
            { date: "2027-01-05", kind: "speaker_changed", speakers: ["ust-b"] },
          ],
        },
      ],
      after: "2026-12-20",
      counts: (occurrence) => occurrence.speakers.includes("ust-b"),
    });
    expect(next).toBe("2027-01-05");
  });
});
