import { describe, expect, it } from "vitest";

import {
  EXCEPTION_DAY_LIMIT,
  occurrenceEditable,
  type Lecture,
  type SchedulePlace,
} from "../src/index.ts";

const JAKARTA: SchedulePlace = { lat: -6.1754, lng: 106.8272, timeZone: "WIB" };
const JAYAPURA: SchedulePlace = { lat: -2.5337, lng: 140.7181, timeZone: "WIT" };

/** Every Wednesday at 19:30. 2026-12-16 is a Wednesday. */
const WEDNESDAY_NIGHT: Lecture<string> = {
  pattern: { kind: "weekly", days: ["wednesday"] },
  timing: { kind: "fixed", time: "19:30" },
  speakers: [],
};

describe("occurrenceEditable: Exceptions only for Occurrences within the next 30 days", () => {
  it("the limit is 30 days", () => {
    expect(EXCEPTION_DAY_LIMIT).toBe(30);
  });

  it.each<[string, string, string, ReturnType<typeof occurrenceEditable>["result"]]>([
    ["Occurrence tomorrow", "2026-12-15T19:00:00+07:00", "2026-12-16", "allowed"],
    ["Occurrence today that has not started", "2026-12-16T19:00:00+07:00", "2026-12-16", "allowed"],
    [
      "Occurrence today that has started",
      "2026-12-16T19:30:00+07:00",
      "2026-12-16",
      "already_past",
    ],
    ["Occurrence last week", "2026-12-15T19:00:00+07:00", "2026-12-09", "already_past"],
    // 2027-01-13 = today + 29, 2027-01-20 = today + 36.
    ["Occurrence in 29 days", "2026-12-15T19:00:00+07:00", "2027-01-13", "allowed"],
    ["Occurrence in 36 days", "2026-12-15T19:00:00+07:00", "2027-01-20", "too_far"],
    ["date without an Occurrence", "2026-12-15T19:00:00+07:00", "2026-12-17", "no_occurrence"],
  ])("%s", (_, now, date, result) => {
    expect(
      occurrenceEditable({ lecture: WEDNESDAY_NIGHT, place: JAKARTA, date, now: new Date(now) })
        .result,
    ).toBe(result);
  });

  it("day 30 is still allowed, day 31 is not", () => {
    const daily: Lecture<string> = {
      pattern: {
        kind: "weekly",
        days: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
      },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [],
    };
    const now = new Date("2026-12-16T08:00:00+07:00");
    const check = (date: string) =>
      occurrenceEditable({ lecture: daily, place: JAKARTA, date, now }).result;
    expect(check("2027-01-15")).toBe("allowed");
    expect(check("2027-01-16")).toBe("too_far");
  });

  it("today is computed in the Place's time zone", () => {
    // 2026-12-16 23:00 WIB = 2026-12-17 01:00 WIT: the Wednesday Occurrence in Jayapura has passed.
    const now = new Date("2026-12-16T23:00:00+07:00");
    expect(
      occurrenceEditable({ lecture: WEDNESDAY_NIGHT, place: JAYAPURA, date: "2026-12-16", now })
        .result,
    ).toBe("already_past");
  });

  it("returns the Occurrence per the pattern when allowed", () => {
    const r = occurrenceEditable({
      lecture: WEDNESDAY_NIGHT,
      place: JAKARTA,
      date: "2026-12-16",
      now: new Date("2026-12-15T19:00:00+07:00"),
    });
    expect(r).toMatchObject({
      result: "allowed",
      occurrence: { date: "2026-12-16", startTime: "19:30", cancelled: false },
    });
  });
});
