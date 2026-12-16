import { addDays, type DateOption } from "./dates.ts";
import {
  computeOccurrences,
  type Lecture,
  type Occurrence,
  type SchedulePlace,
} from "./occurrences.ts";
import { localDate } from "./time-zones.ts";

/** Exceptions may only be recorded for Occurrences up to this many days after today (Place local). */
export const EXCEPTION_DAY_LIMIT = 30;

export type OccurrenceEditable<P> =
  | { result: "allowed"; occurrence: Occurrence<P> }
  /** The Occurrence has started or its date has passed. */
  | { result: "already_past" }
  /** More than EXCEPTION_DAY_LIMIT days ahead. */
  | { result: "too_far" }
  /** The Lecture's pattern does not fall on that date. */
  | { result: "no_occurrence" };

/**
 * Whether the Lecture's Occurrence on `date` (Place local) may get an Exception at
 * `now`: the Occurrence must exist per the pattern, not have started, and be at most
 * EXCEPTION_DAY_LIMIT days after today in the Place's time zone.
 */
export function occurrenceEditable<P>({
  lecture,
  place,
  date,
  now,
}: {
  lecture: Lecture<P>;
  place: SchedulePlace;
  date: DateOption;
  now: Date;
}): OccurrenceEditable<P> {
  const today = localDate(now, place.timeZone);
  if (date < today) return { result: "already_past" };
  if (date > addDays(today, EXCEPTION_DAY_LIMIT)) return { result: "too_far" };
  const [occurrence] = computeOccurrences({ lecture, place, range: { from: date, until: date } });
  if (!occurrence) return { result: "no_occurrence" };
  if (occurrence.start.getTime() <= now.getTime()) return { result: "already_past" };
  return { result: "allowed", occurrence };
}
