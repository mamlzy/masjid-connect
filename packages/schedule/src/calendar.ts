import { addDays, type Day, type LocalDate } from "./dates.ts";
import { computeOccurrences, type Pattern, type LectureTiming } from "./occurrences.ts";
import type { Time, TimeZone } from "./time-zones.ts";

/**
 * Calendar: .ics files (RFC 5545) and Google Calendar template links for Occurrences and
 * Recurring Lectures. Pure functions: the "now" time (DTSTAMP) is always given by the caller.
 */

/** Lectures have no end time; calendar events are made this long. */
export const OCCURRENCE_DURATION_MINUTES = 90;

const PRODID = "-//Masjid Connect//Jadwal Kajian//ID";

/** Contents of a calendar event. */
export type CalendarEvent = {
  /** Unique, stable id, e.g. `sesi-<lectureId>-<date>@masjid-connect`. */
  uid: string;
  title: string;
  description?: string;
  /** Place name and address. */
  location?: string;
  /** Lecture page. */
  url?: string;
};

export type OccurrenceEvent = CalendarEvent & {
  /** Absolute start time of the Occurrence. */
  start: Date;
  /** Defaults to `OCCURRENCE_DURATION_MINUTES`. */
  durationMinutes?: number;
};

/** .ics file containing one Occurrence (one VEVENT, UTC times). */
export function occurrenceIcs(event: OccurrenceEvent, created: Date): string {
  const done = addMinutes(event.start, event.durationMinutes ?? OCCURRENCE_DURATION_MINUTES);
  return calendar([
    ...vevent(event, created, [`DTSTART:${utc(event.start)}`, `DTEND:${utc(done)}`]),
  ]);
}

/** "Add to Google Calendar" (template) link for one Occurrence. */
export function linkGoogleCalendar(event: OccurrenceEvent): string {
  const done = addMinutes(event.start, event.durationMinutes ?? OCCURRENCE_DURATION_MINUTES);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${utc(event.start)}/${utc(done)}`,
  });
  if (event.description) params.set("details", event.description);
  if (event.location) params.set("location", event.location);
  return `https://calendar.google.com/calendar/render?${params}`;
}

export type RecurringEvent = CalendarEvent & {
  pattern: Pattern;
  timing: LectureTiming;
  timeZone: TimeZone;
  /** The event starts at the first occurrence on or after this date (Place local). */
  startFrom: LocalDate;
  durationMinutes?: number;
};

/**
 * Recurring .ics file for a Recurring Lecture with a fixed time: a weekly or
 * Nth-week rule. Null when the Lecture cannot recur in a calendar (One-off, or "ba'da"
 * whose time shifts; those are only offered per Occurrence).
 */
export function recurringIcs(event: RecurringEvent, created: Date): string | null {
  const rrule = recurrenceRule(event.pattern, event.timing);
  if (!rrule || event.timing.kind !== "fixed") return null;
  const time = event.timing.time;

  // First occurrence on/after `startFrom`. A 5th week can be months away.
  const [first] = computeOccurrences({
    lecture: { pattern: event.pattern, timing: event.timing, speakers: [] },
    place: { lat: 0, lng: 0, timeZone: event.timeZone },
    range: { from: event.startFrom, until: addDays(event.startFrom, 400) },
  });
  if (!first) return null;

  const tzid = IANA[event.timeZone];
  const done = addHours(time, event.durationMinutes ?? OCCURRENCE_DURATION_MINUTES);
  const endDate = addDays(first.date, done.day);
  return calendar([
    ...vtimezone(event.timeZone),
    ...vevent(event, created, [
      `DTSTART;TZID=${tzid}:${local(first.date, time)}`,
      `DTEND;TZID=${tzid}:${local(endDate, done.time)}`,
      `RRULE:${rrule}`,
    ]),
  ]);
}

/**
 * RRULE (RFC 5545) for a Recurring Lecture with a fixed time, e.g.
 * `FREQ=WEEKLY;BYDAY=MO,TH` or `FREQ=MONTHLY;BYDAY=1FR,3FR`. Null when it cannot
 * recur in a calendar.
 */
export function recurrenceRule(pattern: Pattern, timing: LectureTiming): string | null {
  if (timing.kind !== "fixed") return null;
  switch (pattern.kind) {
    case "weekly":
      return pattern.days.length
        ? `FREQ=WEEKLY;WKST=MO;BYDAY=${sortDays(pattern.days)
            .map((day) => ICS_DAYS[day])
            .join(",")}`
        : null;
    case "monthly": {
      const week = [...new Set(pattern.weeksOfMonth)].toSorted((a, b) => a - b);
      return week.length
        ? `FREQ=MONTHLY;BYDAY=${week.map((n) => `${n}${ICS_DAYS[pattern.day]}`).join(",")}`
        : null;
    }
    case "one_off":
      return null;
  }
}

const ICS_DAYS: Record<Day, string> = {
  monday: "MO",
  tuesday: "TU",
  wednesday: "WE",
  thursday: "TH",
  friday: "FR",
  saturday: "SA",
  sunday: "SU",
};

const sortDays = (days: Day[]) => {
  const order = Object.keys(ICS_DAYS);
  return [...new Set(days)].toSorted((a, b) => order.indexOf(a) - order.indexOf(b));
};

const IANA: Record<TimeZone, string> = {
  WIB: "Asia/Jakarta",
  WITA: "Asia/Makassar",
  WIT: "Asia/Jayapura",
};

const OFFSET: Record<TimeZone, string> = { WIB: "+0700", WITA: "+0800", WIT: "+0900" };

/** Indonesia has no DST: one STANDARD component is enough. */
function vtimezone(zone: TimeZone): string[] {
  return [
    "BEGIN:VTIMEZONE",
    `TZID:${IANA[zone]}`,
    "BEGIN:STANDARD",
    "DTSTART:19700101T000000",
    `TZOFFSETFROM:${OFFSET[zone]}`,
    `TZOFFSETTO:${OFFSET[zone]}`,
    `TZNAME:${zone}`,
    "END:STANDARD",
    "END:VTIMEZONE",
  ];
}

/** `20261217T193000` (local time, used together with TZID). */
function local(date: LocalDate, time: Time): string {
  return `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;
}

function addHours(time: Time, minutes: number): { time: Time; day: number } {
  const total = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) + minutes;
  const inDays = total % 1440;
  const hh = String(Math.floor(inDays / 60)).padStart(2, "0");
  const mm = String(inDays % 60).padStart(2, "0");
  return { time: `${hh}:${mm}`, day: Math.floor(total / 1440) };
}

function vevent(event: CalendarEvent, created: Date, timings: string[]): string[] {
  return [
    "BEGIN:VEVENT",
    `UID:${text(event.uid)}`,
    `DTSTAMP:${utc(created)}`,
    ...timings,
    `SUMMARY:${text(event.title)}`,
    ...(event.description ? [`DESCRIPTION:${text(event.description)}`] : []),
    ...(event.location ? [`LOCATION:${text(event.location)}`] : []),
    ...(event.url ? [`URL:${event.url}`] : []),
    "END:VEVENT",
  ];
}

function calendar(content: string[]): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${PRODID}`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...content,
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * 60_000);
}

/** `20261217T123000Z`. */
function utc(instant: Date): string {
  return instant
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z")
    .replace(/[-:]/g, "");
}

/** Escape a TEXT value (RFC 5545 §3.3.11). */
function text(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

const encoder = new TextEncoder();

/** Fold lines > 75 octets (RFC 5545 §3.1) without splitting UTF-8 characters. */
function fold(line: string): string {
  const slices: string[] = [];
  let now = "";
  let octets = 0;
  for (const letters of line) {
    const size = encoder.encode(letters).length;
    // Continuation lines start with one space, which counts too.
    const limit = slices.length ? 74 : 75;
    if (octets + size > limit) {
      slices.push(now);
      now = "";
      octets = 0;
    }
    now += letters;
    octets += size;
  }
  slices.push(now);
  return slices.join("\r\n ");
}
