import { describe, expect, it } from "vitest";

import {
  DAYS,
  formatDate,
  formatDayMonth,
  formatTime,
  dayName,
  joinList,
  weekOf,
  localDate,
  zoneFromIana,
} from "../src/index.ts";

describe("formatTime", () => {
  it.each([
    { time: "19:30", place: "WITA", visitor: undefined, result: "19:30 WITA" },
    { time: "19:30", place: "WITA", visitor: "WITA", result: "19:30 WITA" },
    { time: "19:30", place: "WITA", visitor: "WIB", result: "19:30 WITA (18:30 WIB)" },
    { time: "19:30", place: "WIB", visitor: "WIT", result: "19:30 WIB (21:30 WIT)" },
    { time: "05:00", place: "WIB", visitor: null, result: "05:00 WIB" },
    { time: "00:30", place: "WIT", visitor: "WIB", result: "00:30 WIT (22:30 WIB)" },
    { time: "23:15", place: "WIB", visitor: "WIT", result: "23:15 WIB (01:15 WIT)" },
  ] as const)(
    "$time $place for visitor $visitor -> $result",
    ({ time, place, visitor, result }) => {
      expect(formatTime(time, place, visitor)).toBe(result);
    },
  );
});

describe("zoneFromIana", () => {
  it.each([
    { iana: "Asia/Jakarta", zone: "WIB" },
    { iana: "Asia/Pontianak", zone: "WIB" },
    { iana: "Asia/Makassar", zone: "WITA" },
    { iana: "Asia/Jayapura", zone: "WIT" },
    { iana: "Europe/London", zone: null },
  ])("$iana -> $zone", ({ iana, zone }) => {
    expect(zoneFromIana(iana)).toBe(zone);
  });
});

describe("days and weeks", () => {
  it("the week starts on Monday and the seventh day is called Ahad", () => {
    expect(DAYS.map(dayName)).toEqual([
      "Senin",
      "Selasa",
      "Rabu",
      "Kamis",
      "Jumat",
      "Sabtu",
      "Ahad",
    ]);
  });

  it.each([
    { testCase: "mid-week", date: "2026-12-17", monday: "2026-12-14", sunday: "2026-12-20" },
    { testCase: "on a Monday", date: "2026-12-14", monday: "2026-12-14", sunday: "2026-12-20" },
    {
      testCase: "a Sunday belongs to the week ending that day",
      date: "2026-12-20",
      monday: "2026-12-14",
      sunday: "2026-12-20",
    },
    {
      testCase: "across the new year",
      date: "2027-01-01",
      monday: "2026-12-28",
      sunday: "2027-01-03",
    },
  ])("weekOf: $testCase", ({ date, monday, sunday }) => {
    const week = weekOf(date);
    expect(week).toHaveLength(7);
    expect(week[0]).toEqual({ date: monday, day: "monday" });
    expect(week[6]).toEqual({ date: sunday, day: "sunday" });
  });
});

describe("localDate", () => {
  it.each([
    { timing: "2026-12-15T16:30:00Z", zone: "WIB", date: "2026-12-15" },
    { timing: "2026-12-15T17:00:00Z", zone: "WIB", date: "2026-12-16" },
    { timing: "2026-12-15T15:30:00Z", zone: "WIT", date: "2026-12-16" },
  ] as const)("$timing in $zone -> $date", ({ timing, zone, date }) => {
    expect(localDate(new Date(timing), zone)).toBe(date);
  });
});

describe("formatDate", () => {
  it.each([
    { date: "2026-12-20", month: "long", result: "Ahad, 20 Desember 2026" },
    { date: "2026-08-01", month: "long", result: "Sabtu, 1 Agustus 2026" },
    { date: "2026-12-27", month: "short", result: "Ahad, 27 Des 2026" },
    { date: "2027-01-04", month: "short", result: "Senin, 4 Jan 2027" },
  ] as const)("$date ($month) -> $result", ({ date, month, result }) => {
    expect(formatDate(date, month)).toBe(result);
  });

  it("formatDayMonth leaves the year out", () => {
    expect(formatDayMonth("2027-01-09")).toBe("Sabtu, 9 Januari");
  });
});

describe("joinList", () => {
  it.each([
    { list: [], result: "" },
    { list: ["a"], result: "a" },
    { list: ["a", "b"], result: "a & b" },
    { list: ["a", "b", "c"], result: "a, b & c" },
  ])("$list -> $result", ({ list, result }) => {
    expect(joinList(list)).toBe(result);
  });
});
