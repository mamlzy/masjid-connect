import {
  speakerFollows,
  placeFollows,
  lectures,
  lectureSpeakers,
  attendances,
  exceptions,
  places,
  type Db,
} from "@workspace/db";
import {
  weekOf,
  buildMyLectures,
  addDays,
  localDate,
  type TimeGroup,
  type DateOption,
} from "@workspace/schedule";
import { and, asc, between, eq, exists, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import { loadLecture } from "../lecture/occurrences.ts";
import {
  DaySchema,
  TimeSchema,
  LectureWithOccurrencesSchema,
  SpeakerSummarySchema,
  OccurrenceSchema,
  DateSchema,
  TimeZoneSchema,
  VisibilityStatusSchema,
} from "../lecture/schema.ts";
import { requireLogin } from "../procedures.ts";
import { VISIBLE_LECTURE_AND_PLACE, VISIBLE_EXCEPTION, latLng } from "../visibility.ts";

export const TimeGroupSchema = z.enum([
  "fajr",
  "morning",
  "asr",
  "maghrib",
  "isha",
] as const satisfies readonly TimeGroup[]);

export const MyLecturesOccurrenceSchema = z.object({
  lecture: LectureWithOccurrencesSchema.omit({ occurrences: true }),
  place: z.object({
    id: z.uuid(),
    name: z.string(),
    kind: z.enum(["mosque", "musalla", "building", "open_space"]),
    location: z.object({ lng: z.number(), lat: z.number() }),
    timeZone: TimeZoneSchema,
  }),
  occurrence: OccurrenceSchema,
  /** The User has recorded Attendance for this Occurrence. */
  attended: z.boolean(),
});

export const MyLecturesSchema = z.object({
  /** Today (WIB) according to the context clock. */
  today: DateSchema,
  /** Context clock time, ISO. The "Saya hadir" button is only for Occurrences whose `start` has passed. */
  now: z.iso.datetime(),
  /** Monday through Sunday; each day holds only the prayer-time groups that have Occurrences. */
  days: z.array(
    z.object({
      date: DateSchema,
      day: DaySchema,
      groups: z.array(
        z.object({ timing: TimeGroupSchema, occurrences: z.array(MyLecturesOccurrenceSchema) }),
      ),
    }),
  ),
});

const MyLecturesExceptionSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("cancelled") }),
    z.object({ kind: z.literal("speaker_changed"), speakers: z.array(SpeakerSummarySchema) }),
    z.object({ kind: z.literal("time_changed"), time: TimeSchema }),
  ])
  .and(z.object({ id: z.uuid(), date: DateSchema, status: VisibilityStatusSchema }));

/** Input for building My Lectures on the client (`buildMyLectures`) while offline. */
export const MyLecturesOfflineSchema = z.object({
  /** Owner of the data; the client stores it per User. */
  userId: z.string(),
  /** Context clock time when the data was built, ISO. */
  createdAt: z.iso.datetime(),
  range: z.object({ from: DateSchema, until: DateSchema }),
  lectures: z.array(
    z.object({
      lecture: LectureWithOccurrencesSchema.omit({ occurrences: true }),
      place: MyLecturesOccurrenceSchema.shape.place,
      exceptions: z.array(MyLecturesExceptionSchema),
    }),
  ),
  followedSpeakers: z.array(z.uuid()),
  followedPlaces: z.array(z.uuid()),
  attended: z.array(z.object({ lectureId: z.uuid(), date: DateSchema })),
});

/**
 * One week of the My Lectures timeline: Occurrences at followed Places, of Lectures whose
 * regular Speakers are followed, and Occurrences whose substitute Speakers are followed.
 * Occurrence dates are local to the Place; the week is counted from today in WIB. Built with
 * `buildMyLectures`, the same function the client uses offline.
 */
const week = requireLogin
  .input(z.object({ date: DateSchema.optional() }))
  .output(MyLecturesSchema)
  .handler(async ({ input, context }) => {
    const now = context.clock.now();
    const weekDays = weekOf(input.date ?? localDate(now, "WIB"));
    const range = { from: weekDays[0]!.date, until: weekDays[6]!.date };
    const data = await myLecturesData(context.db, context.user.id, range);
    return buildMyLectures(data, { nowInstant: now, date: input.date });
  });

/** Number of weeks stored for offline use, starting this week. */
export const OFFLINE_WEEKS = 4;

/**
 * This User's My Lectures data for {@link OFFLINE_WEEKS} weeks from this week's Monday (WIB):
 * candidate Lectures with their Exceptions, Follows, and Attendance. The client builds
 * Occurrences from it with the schedule module when offline.
 */
const offline = requireLogin.output(MyLecturesOfflineSchema).handler(async ({ context }) => {
  const now = context.clock.now();
  const from = weekOf(localDate(now, "WIB"))[0]!.date;
  const range = { from, until: addDays(from, OFFLINE_WEEKS * 7 - 1) };
  const data = await myLecturesData(context.db, context.user.id, range);
  return { userId: context.user.id, createdAt: now.toISOString(), ...data };
});

/**
 * My Lectures input within `range`: visible Lectures that may have Occurrences for this User
 * (followed Place, followed regular Speaker, or a Speaker-change Exception to a followed
 * Speaker), plus their Follows and Attendance. Per-Occurrence filtering happens in
 * `buildMyLectures`.
 */
export async function myLecturesData(db: Db, userId: string, range: Range) {
  const followedSpeakers = db
    .select({ id: speakerFollows.speakerId })
    .from(speakerFollows)
    .where(eq(speakerFollows.userId, userId));
  const followedPlaces = db
    .select({ id: placeFollows.placeId })
    .from(placeFollows)
    .where(eq(placeFollows.userId, userId));

  const rows = await db
    .select({ lecture: lectures, place: places })
    .from(lectures)
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(
      and(
        VISIBLE_LECTURE_AND_PLACE,
        or(
          inArray(lectures.placeId, followedPlaces),
          exists(
            db
              .select({ x: sql`1` })
              .from(lectureSpeakers)
              .where(
                and(
                  eq(lectureSpeakers.lectureId, lectures.id),
                  inArray(lectureSpeakers.speakerId, followedSpeakers),
                ),
              ),
          ),
          exists(
            db
              .select({ x: sql`1` })
              .from(exceptions)
              .where(
                and(
                  eq(exceptions.lectureId, lectures.id),
                  VISIBLE_EXCEPTION,
                  between(exceptions.occurrenceDate, range.from, range.until),
                  sql`${exceptions.speakerIds} && ARRAY(${followedSpeakers})`,
                ),
              ),
          ),
        ),
      ),
    )
    .orderBy(asc(lectures.id));

  const attended = await db
    .select({ lectureId: attendances.lectureId, date: attendances.occurrenceDate })
    .from(attendances)
    .where(
      and(
        eq(attendances.userId, userId),
        between(attendances.occurrenceDate, range.from, range.until),
      ),
    )
    .orderBy(asc(attendances.occurrenceDate), asc(attendances.lectureId));

  return {
    range,
    lectures: await loadLecture(
      db,
      rows.map((b) => ({
        lecture: b.lecture,
        place: {
          id: b.place.id,
          name: b.place.name,
          kind: b.place.kind,
          location: latLng(b.place.location),
          timeZone: b.place.timeZone,
        },
      })),
      range,
    ),
    followedSpeakers: (await followedSpeakers).map((r) => r.id).toSorted(),
    followedPlaces: (await followedPlaces).map((r) => r.id).toSorted(),
    attended,
  };
}

type Range = { from: DateOption; until: DateOption };

export const myLecturesRouter = { week, offline };
