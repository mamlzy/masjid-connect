import ICAL from "ical.js";
import { describe, expect, it } from "vitest";

import {
  recurringIcs,
  occurrenceIcs,
  linkGoogleCalendar,
  type Pattern,
  type LectureTiming,
} from "../src/index.ts";

const CREATED = new Date("2026-12-15T12:00:00Z");

/** Parses .ics with ical.js (an RFC 5545 parser) and returns the first VEVENT. */
function parse(ics: string) {
  const calendar = new ICAL.Component(ICAL.parse(ics));
  // Like a calendar client: the file's VTIMEZONE is used for TZID.
  for (const tz of calendar.getAllSubcomponents("vtimezone")) {
    ICAL.TimezoneService.register(tz);
  }
  const vevent = calendar.getFirstSubcomponent("vevent");
  if (!vevent) throw new Error("no VEVENT");
  return { calendar, vevent, event: new ICAL.Event(vevent) };
}

describe("occurrenceIcs", () => {
  it("turns one Occurrence into a VEVENT with the right title, time, and location", () => {
    const ics = occurrenceIcs(
      {
        uid: "sesi-k1-2026-12-17@masjid-connect",
        title: "Kajian Tafsir Al-Qur'an",
        description: "Pemateri: Ust. Ahmad Fauzan",
        location: "Masjid Istiqlal, Jl. Taman Wijaya Kusuma, Jakarta",
        start: new Date("2026-12-17T12:30:00Z"),
      },
      CREATED,
    );

    const { calendar, event } = parse(ics);
    expect(calendar.getFirstPropertyValue("version")).toBe("2.0");
    expect(calendar.getFirstPropertyValue("prodid")).toBeTruthy();
    expect(event.uid).toBe("sesi-k1-2026-12-17@masjid-connect");
    expect(event.summary).toBe("Kajian Tafsir Al-Qur'an");
    expect(event.description).toBe("Pemateri: Ust. Ahmad Fauzan");
    expect(event.location).toBe("Masjid Istiqlal, Jl. Taman Wijaya Kusuma, Jakarta");
    expect(event.startDate.toJSDate().toISOString()).toBe("2026-12-17T12:30:00.000Z");
    // Lectures have no end time: 90 minutes.
    expect(event.endDate.toJSDate().toISOString()).toBe("2026-12-17T14:00:00.000Z");
    expect(event.isRecurring()).toBe(false);
  });

  it("uses CRLF, folds long lines, and escapes commas, semicolons, and newlines", () => {
    const length = "Kajian ".repeat(20).trim();
    const ics = occurrenceIcs(
      {
        uid: "u1@masjid-connect",
        title: length,
        description: "Baris satu\nBaris dua; dengan titik koma, dan koma",
        location: "Aula A, Gedung B",
        start: new Date("2026-12-17T12:30:00Z"),
      },
      CREATED,
    );

    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(
      true,
    );
    expect(ics).toContain("Baris satu\\nBaris dua\\; dengan titik koma\\, dan koma");

    const { event } = parse(ics);
    expect(event.summary).toBe(length);
    expect(event.description).toBe("Baris satu\nBaris dua; dengan titik koma, dan koma");
    expect(event.location).toBe("Aula A, Gedung B");
  });
});

describe("linkGoogleCalendar", () => {
  it("fills in title, UTC time, location, and description in the template link", () => {
    const link = new URL(
      linkGoogleCalendar({
        uid: "u1@masjid-connect",
        title: "Kajian Tafsir & Hadits",
        description: "Pemateri: Ust. Ahmad Fauzan\nhttps://masjidconnect.id/kajian/k1",
        location: "Masjid Raya Makassar, Jl. Masjid Raya",
        start: new Date("2026-12-17T11:30:00Z"),
      }),
    );

    expect(link.origin + link.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(Object.fromEntries(link.searchParams)).toEqual({
      action: "TEMPLATE",
      text: "Kajian Tafsir & Hadits",
      dates: "20261217T113000Z/20261217T130000Z",
      details: "Pemateri: Ust. Ahmad Fauzan\nhttps://masjidconnect.id/kajian/k1",
      location: "Masjid Raya Makassar, Jl. Masjid Raya",
    });
  });
});

/** Start times (UTC ISO) of the first `n` occurrences of a recurring event. */
function occurrences(event: ICAL.Event, n: number): string[] {
  const iterator = event.iterator();
  const result: string[] = [];
  for (let t = iterator.next(); t && result.length < n; t = iterator.next()) {
    result.push(t.toJSDate().toISOString());
  }
  return result;
}

describe("recurringIcs", () => {
  const recurringEvent = {
    uid: "kajian-k1@masjid-connect",
    title: "Kajian Riyadhus Shalihin",
    location: "Masjid Raya Makassar",
  };

  it("a weekly Recurring Lecture on Monday and Thursday at 19:30 WITA repeats every week from the next occurrence", () => {
    const ics = recurringIcs(
      {
        ...recurringEvent,
        pattern: { kind: "weekly", days: ["monday", "thursday"] },
        timing: { kind: "fixed", time: "19:30" },
        timeZone: "WITA",
        // Tuesday: the first occurrence is Thursday 17 December.
        startFrom: "2026-12-15",
      },
      CREATED,
    );

    const { event } = parse(ics!);
    expect(event.summary).toBe("Kajian Riyadhus Shalihin");
    expect(event.isRecurring()).toBe(true);
    expect(event.startDate.zone?.tzid).toBe("Asia/Makassar");
    expect(occurrences(event, 5)).toEqual([
      "2026-12-17T11:30:00.000Z",
      "2026-12-21T11:30:00.000Z",
      "2026-12-24T11:30:00.000Z",
      "2026-12-28T11:30:00.000Z",
      "2026-12-31T11:30:00.000Z",
    ]);
    expect(event.endDate.toJSDate().toISOString()).toBe("2026-12-17T13:00:00.000Z");
  });

  it("a monthly Recurring Lecture on the 1st and 3rd Friday repeats every month", () => {
    const ics = recurringIcs(
      {
        ...recurringEvent,
        pattern: { kind: "monthly", day: "friday", weeksOfMonth: [3, 1] },
        timing: { kind: "fixed", time: "20:00" },
        timeZone: "WIB",
        startFrom: "2026-12-15",
      },
      CREATED,
    );

    const { event } = parse(ics!);
    expect(event.startDate.zone?.tzid).toBe("Asia/Jakarta");
    expect(occurrences(event, 5)).toEqual([
      "2026-12-18T13:00:00.000Z",
      "2027-01-01T13:00:00.000Z",
      "2027-01-15T13:00:00.000Z",
      "2027-02-05T13:00:00.000Z",
      "2027-02-19T13:00:00.000Z",
    ]);
  });

  it("the 5th week only occurs in months that have one", () => {
    const ics = recurringIcs(
      {
        ...recurringEvent,
        pattern: { kind: "monthly", day: "sunday", weeksOfMonth: [5] },
        timing: { kind: "fixed", time: "08:00" },
        timeZone: "WIT",
        startFrom: "2026-12-15",
      },
      CREATED,
    );

    const { event } = parse(ics!);
    expect(event.startDate.zone?.tzid).toBe("Asia/Jayapura");
    expect(occurrences(event, 3)).toEqual([
      "2027-01-30T23:00:00.000Z",
      "2027-05-29T23:00:00.000Z",
      "2027-08-28T23:00:00.000Z",
    ]);
  });

  it.each<{ testCase: string; pattern: Pattern; timing: LectureTiming }>([
    {
      testCase: "ba'da sholat (time shifts)",
      pattern: { kind: "weekly", days: ["thursday"] },
      timing: { kind: "after_prayer", prayer: "maghrib" },
    },
    {
      testCase: "One-off Lecture",
      pattern: { kind: "one_off", date: "2026-12-20" },
      timing: { kind: "fixed", time: "09:00" },
    },
  ])("does not recur for $testCase", ({ pattern, timing }) => {
    expect(
      recurringIcs(
        { ...recurringEvent, pattern, timing, timeZone: "WIB", startFrom: "2026-12-15" },
        CREATED,
      ),
    ).toBeNull();
  });
});
