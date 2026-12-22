import { lectureKind, lectures, lectureSpeakers, speakers, type Db } from "@workspace/db";
import {
  dayOf,
  prayerSchedule,
  AFTER_PRAYER_MINUTES,
  localDate,
  type Day,
  type Pattern,
  type SchedulePlace,
  type LectureTiming,
} from "@workspace/schedule";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";

import { VISIBLE_LECTURE, VISIBLE_SPEAKER, visibilityStatus } from "../visibility.ts";
import { summarizeSpeaker } from "./occurrences.ts";
import {
  SpeakerSummarySchema,
  PatternSchema,
  LectureTimingSchema,
  VisibilityStatusSchema,
} from "./schema.ts";

/** Largest time difference for two Lectures to count as the same. */
export const DUPLICATE_MINUTES = 30;

/** Lectures similar to the User's input, offered for Confirmation. */
export const SimilarLectureSchema = z.object({
  id: z.uuid(),
  kind: z.enum(lectureKind.enumValues),
  title: z.string(),
  status: VisibilityStatusSchema,
  /** To confirm this content; see `confirmation.give`. */
  revision: z.number().int(),
  pattern: PatternSchema,
  timing: LectureTimingSchema,
  speakers: z.array(SpeakerSummarySchema),
});
export type SimilarLectures = z.infer<typeof SimilarLectureSchema>;

/**
 * Visible Lectures (not Proposed by an On Hold account) at the same Place whose pattern days
 * overlap and whose times are close (≤ 30 minutes apart, or "ba'da" the same prayer). A fixed
 * time is compared with the estimated "ba'da" time at the Place's location. `exceptId` leaves
 * out the Lecture being corrected.
 */
export async function findSimilarLectures(
  db: Pick<Db, "select">,
  fields: { placeId: string; pattern: Pattern; timing: LectureTiming },
  place: SchedulePlace,
  now: Date,
  exceptId?: string,
): Promise<SimilarLectures[]> {
  const candidates = await db
    .select()
    .from(lectures)
    .where(
      and(
        eq(lectures.placeId, fields.placeId),
        VISIBLE_LECTURE,
        exceptId ? ne(lectures.id, exceptId) : undefined,
      ),
    )
    .orderBy(asc(lectures.createdAt), asc(lectures.id));

  const today = localDate(now, place.timeZone);
  const similar = candidates.filter((lecture) => {
    if (!patternsOverlap(lecture.pattern, fields.pattern)) return false;
    const reference =
      [lecture.pattern, fields.pattern].find((p) => p.kind === "one_off")?.date ?? today;
    const afterPrayerMinutes = (prayer: keyof ReturnType<typeof prayerSchedule>) =>
      toMinutes(prayerSchedule(place, reference)[prayer].time) + AFTER_PRAYER_MINUTES;
    return timesClose(lecture.timing, fields.timing, afterPrayerMinutes);
  });
  if (!similar.length) return [];

  const relations = await db
    .select({ lectureId: lectureSpeakers.lectureId, speakers })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .where(
      and(
        inArray(
          lectureSpeakers.lectureId,
          similar.map((lecture) => lecture.id),
        ),
        VISIBLE_SPEAKER,
      ),
    )
    .orderBy(asc(lectureSpeakers.position));

  return similar.map((lecture) => ({
    id: lecture.id,
    kind: lecture.kind,
    title: lecture.title,
    status: visibilityStatus(lecture.status),
    revision: lecture.revision,
    pattern: lecture.pattern,
    timing: lecture.timing,
    speakers: relations
      .filter((r) => r.lectureId === lecture.id)
      .map((r) => summarizeSpeaker(r.speakers)),
  }));
}

const ALL_WEEKS = [1, 2, 3, 4, 5];

/** Which occurrence of its weekday a date is within its month (dates 1-7 = 1st, ...). */
const weeksOfMonth = (date: string) => Math.ceil(Number(date.slice(8, 10)) / 7);

/** Pattern days and the Nth weeks an Occurrence can fall on. */
function slot(pattern: Exclude<Pattern, { kind: "one_off" }>): Map<Day, number[]> {
  return pattern.kind === "weekly"
    ? new Map(pattern.days.map((day) => [day, ALL_WEEKS]))
    : new Map([[pattern.day, pattern.weeksOfMonth]]);
}

/** Whether two patterns can produce Occurrences on the same date. */
export function patternsOverlap(a: Pattern, b: Pattern): boolean {
  if (a.kind === "one_off" && b.kind === "one_off") return a.date === b.date;
  if (a.kind === "one_off" || b.kind === "one_off") {
    const [oneOff, recurring] = a.kind === "one_off" ? [a, b] : [b, a];
    if (oneOff.kind !== "one_off" || recurring.kind === "one_off") return false;
    return slot(recurring).get(dayOf(oneOff.date))?.includes(weeksOfMonth(oneOff.date)) ?? false;
  }
  const sb = slot(b);
  return [...slot(a)].some(([day, week]) => week.some((n) => sb.get(day)?.includes(n)));
}

function timesClose(
  a: LectureTiming,
  b: LectureTiming,
  afterPrayerMinutes: (
    prayer: Extract<LectureTiming, { kind: "after_prayer" }>["prayer"],
  ) => number,
): boolean {
  if (a.kind === "after_prayer" && b.kind === "after_prayer") return a.prayer === b.prayer;
  const minutes = (timing: LectureTiming) =>
    timing.kind === "fixed" ? toMinutes(timing.time) : afterPrayerMinutes(timing.prayer);
  return Math.abs(minutes(a) - minutes(b)) <= DUPLICATE_MINUTES;
}

function toMinutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}
