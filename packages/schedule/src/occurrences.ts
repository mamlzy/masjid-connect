import { addDays, dayOf, datesWithin, type Day, type LocalDate } from "./dates.ts";
import { prayerSchedule, type PrayerName } from "./prayer-times.ts";
import { instantToLocalTime, localTimeToInstant, type Time, type TimeZone } from "./time-zones.ts";

/** Offset of "ba'da sholat X" from prayer time X. */
export const AFTER_PRAYER_MINUTES = 15;

export type Pattern =
  /** Weekly Recurring Lecture: one or more days. */
  | { kind: "weekly"; days: Day[] }
  /** Monthly Recurring Lecture: the Nth occurrence of that day in the calendar month (1-5). */
  | { kind: "monthly"; day: Day; weeksOfMonth: number[] }
  /** One-off Lecture. */
  | { kind: "one_off"; date: LocalDate };

export type LectureTiming =
  /** Fixed time in Place local time. */
  | { kind: "fixed"; time: Time }
  /** "Ba'da sholat X": estimated as prayer time X + 15 minutes. */
  | { kind: "after_prayer"; prayer: PrayerName };

/** The parts of a Lecture needed to compute Occurrences. `P` is the caller's Speaker shape. */
export type Lecture<P> = {
  pattern: Pattern;
  timing: LectureTiming;
  speakers: P[];
};

/**
 * Exception for one Occurrence. Extra fields (id, status, proposer) are allowed and
 * returned as is in `Occurrence.exceptions`.
 */
export type Exception<P> =
  | { date: LocalDate; kind: "cancelled" }
  | { date: LocalDate; kind: "speaker_changed"; speakers: P[] }
  | { date: LocalDate; kind: "time_changed"; time: Time };

export type SchedulePlace = { lat: number; lng: number; timeZone: TimeZone };

export type Occurrence<P, C extends Exception<P> = Exception<P>> = {
  date: LocalDate;
  day: Day;
  /** Start time in Place local time. */
  startTime: Time;
  /** Absolute start time. */
  start: Date;
  /** Start time is estimated from a prayer time (shown with "~"). */
  estimate: boolean;
  /** Effective Speakers for this Occurrence. */
  speakers: P[];
  /** Speakers per the pattern, present only when this Occurrence changes Speakers. */
  originalSpeakers?: P[];
  cancelled: boolean;
  /** This Occurrence has any Exception. */
  changed: boolean;
  /** Exceptions that apply to this Occurrence, in input order. */
  exceptions: C[];
};

export type ComputeOccurrencesInput<P, C extends Exception<P>> = {
  lecture: Lecture<P>;
  exceptions?: C[];
  place: SchedulePlace;
  /** Range of Place-local dates, both ends inclusive. */
  range: { from: LocalDate; until: LocalDate };
};

export function computeOccurrences<P, C extends Exception<P> = Exception<P>>({
  lecture,
  exceptions = [],
  place,
  range,
}: ComputeOccurrencesInput<P, C>): Occurrence<P, C>[] {
  return datesWithin(range.from, range.until)
    .filter((date) => matchesPattern(lecture.pattern, date))
    .map((date) => {
      const appliesOn = exceptions.filter((exception) => exception.date === date);
      const occurrence: Occurrence<P, C> = {
        date,
        day: dayOf(date),
        ...startsByPattern(lecture.timing, place, date),
        speakers: lecture.speakers,
        cancelled: false,
        changed: appliesOn.length > 0,
        exceptions: appliesOn,
      };
      for (const exception of appliesOn) {
        switch (exception.kind) {
          case "cancelled":
            occurrence.cancelled = true;
            break;
          case "speaker_changed":
            occurrence.originalSpeakers = lecture.speakers;
            occurrence.speakers = exception.speakers;
            break;
          case "time_changed":
            occurrence.startTime = exception.time;
            occurrence.start = localTimeToInstant(date, exception.time, place.timeZone);
            occurrence.estimate = false;
            break;
        }
      }
      return occurrence;
    });
}

/** How many days after the shown week `nextOccurrenceDate` looks ahead. */
export const NEXT_OCCURRENCE_DAY_LIMIT = 120;

/**
 * Date of the first non-cancelled Occurrence of any of `lectures` after `after`, at most
 * NEXT_OCCURRENCE_DAY_LIMIT days later, or null. `counts` narrows which Occurrences count
 * (e.g. only those of one Speaker).
 */
export function nextOccurrenceDate<P, C extends Exception<P> = Exception<P>>({
  lectures,
  after,
  counts = () => true,
}: {
  lectures: Omit<ComputeOccurrencesInput<P, C>, "range">[];
  after: LocalDate;
  counts?: (occurrence: Occurrence<P, C>) => boolean;
}): LocalDate | null {
  const dates = datesWithin(addDays(after, 1), addDays(after, NEXT_OCCURRENCE_DAY_LIMIT));
  // Day by day, so the prayer times of later Occurrences are never computed.
  const next = dates.find((date) =>
    lectures.some((lecture) =>
      computeOccurrences({ ...lecture, range: { from: date, until: date } }).some(
        (occurrence) => !occurrence.cancelled && counts(occurrence),
      ),
    ),
  );
  return next ?? null;
}

function matchesPattern(pattern: Pattern, date: LocalDate): boolean {
  switch (pattern.kind) {
    case "weekly":
      return pattern.days.includes(dayOf(date));
    case "monthly": {
      // Days 1..7 of the month are the first occurrence, 8..14 the second, etc.
      const nthOccurrence = Math.ceil(Number(date.slice(8, 10)) / 7);
      return dayOf(date) === pattern.day && pattern.weeksOfMonth.includes(nthOccurrence);
    }
    case "one_off":
      return date === pattern.date;
  }
}

function startsByPattern(
  timing: LectureTiming,
  place: SchedulePlace,
  date: LocalDate,
): { startTime: Time; start: Date; estimate: boolean } {
  if (timing.kind === "fixed") {
    return {
      startTime: timing.time,
      start: localTimeToInstant(date, timing.time, place.timeZone),
      estimate: false,
    };
  }
  const prayer = prayerSchedule(place, date)[timing.prayer].at;
  const start = new Date(prayer.getTime() + AFTER_PRAYER_MINUTES * 60_000);
  return { startTime: instantToLocalTime(start, place.timeZone), start, estimate: true };
}
