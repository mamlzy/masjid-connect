import { ORPCError } from "@orpc/server";
import { placeKind, lectures, lectureSpeakers, speakers, exceptions, places } from "@workspace/db";
import {
  addDays,
  localDate,
  NEXT_OCCURRENCE_DAY_LIMIT,
  nextOccurrenceDate,
  weekOf,
} from "@workspace/schedule";
import { and, arrayContains, asc, between, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { loadLecture, occurrencesWithin, summarizeSpeaker } from "../lecture/occurrences.ts";
import {
  DaySchema,
  LectureWithOccurrencesSchema,
  SpeakerSummarySchema,
  DateSchema,
  TimeZoneSchema,
} from "../lecture/schema.ts";
import { visiblePhoto } from "../photo/speaker-photos.ts";
import { publicProcedure } from "../procedures.ts";
import { THRESHOLD, speakerScore, withoutHonorific } from "../search/router.ts";
import {
  VISIBLE_LECTURE_AND_PLACE,
  VISIBLE_SPEAKER,
  VISIBLE_EXCEPTION,
  latLng,
} from "../visibility.ts";
import { speakerTarget } from "./target.ts";

export const SpeakerProfileSchema = SpeakerSummarySchema.extend({
  alias: z.array(z.string()),
  /** Official links (YouTube, Instagram, ...). */
  links: z.array(z.string()),
  /** The Admin-approved photo; null = show a placeholder by gender. */
  photo: z.string().nullable(),
  /** Today's date (WIB, by the context clock). */
  today: DateSchema,
  /** Monday to Sunday of the requested week. */
  week: z.array(z.object({ date: DateSchema, day: DaySchema })),
  /** Lectures they teach with Occurrences that week (Exceptions applied), by first Occurrence. */
  lectures: z.array(
    LectureWithOccurrencesSchema.extend({
      place: z.object({
        id: z.uuid(),
        name: z.string(),
        kind: z.enum(placeKind.enumValues),
        timeZone: TimeZoneSchema,
        location: z.object({ lng: z.number(), lat: z.number() }),
      }),
    }),
  ),
  /**
   * Date of the first non-cancelled Occurrence after that week that `lectures` would list, at
   * most NEXT_OCCURRENCE_DAY_LIMIT days ahead.
   */
  nextOccurrenceDate: DateSchema.nullable(),
});

const profile = publicProcedure
  .input(
    z.object({
      id: z.uuid(),
      /** Any date in the requested week; defaults to today (WIB). */
      date: DateSchema.optional(),
    }),
  )
  .output(SpeakerProfileSchema)
  .handler(async ({ input, context }) => {
    // An old link to a merged Speaker returns the profile it was merged into (a different id).
    const id = await speakerTarget(context.db, input.id);
    const [row] = id
      ? await context.db
          .select()
          .from(speakers)
          .where(and(eq(speakers.id, id), VISIBLE_SPEAKER))
      : [];
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Pemateri tidak ditemukan" });

    const today = localDate(context.clock.now(), "WIB");
    const week = weekOf(input.date ?? today);
    const range = { from: week[0]!.date, until: week[6]!.date };
    const loadRange = {
      from: range.from,
      until: addDays(range.until, NEXT_OCCURRENCE_DAY_LIMIT),
    };

    // Lectures they teach by pattern, plus other Lectures they teach as a substitute
    // Speaker, this week or in the days searched for the next Occurrence.
    const ownOnly = await context.db
      .select({ lecture: lectures, place: places })
      .from(lectureSpeakers)
      .innerJoin(lectures, eq(lectureSpeakers.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(and(eq(lectureSpeakers.speakerId, row.id), VISIBLE_LECTURE_AND_PLACE));
    const replacing = await context.db
      .selectDistinct({ lecture: lectures, place: places })
      .from(exceptions)
      .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(
        and(
          arrayContains(exceptions.speakerIds, [row.id]),
          between(exceptions.occurrenceDate, loadRange.from, loadRange.until),
          VISIBLE_EXCEPTION,
          VISIBLE_LECTURE_AND_PLACE,
        ),
      );
    const rowsByLecture = new Map(
      [...ownOnly, ...replacing].map((lectureRow) => [lectureRow.lecture.id, lectureRow]),
    );

    const theyFilled = (list: { id: string }[] | null) =>
      !!list?.some((speaker) => speaker.id === row.id);
    // Occurrences they teach, or were meant to teach but were replaced in (shown struck through).
    const listed = (occurrence: {
      speakers: { id: string }[];
      originalSpeakers?: { id: string }[] | null;
    }) => theyFilled(occurrence.speakers) || theyFilled(occurrence.originalSpeakers ?? null);
    const loaded = await loadLecture(
      context.db,
      [...rowsByLecture.values()].map((lectureRow) => ({
        lecture: lectureRow.lecture,
        place: { ...latLng(lectureRow.place.location), timeZone: lectureRow.place.timeZone },
      })),
      loadRange,
    );
    const counted = occurrencesWithin(loaded, range)
      .map((lecture) => ({ ...lecture, occurrences: lecture.occurrences.filter(listed) }))
      .filter((lecture) => lecture.occurrences.length > 0)
      .toSorted((a, b) => a.occurrences[0]!.start.localeCompare(b.occurrences[0]!.start));

    return {
      id: row.id,
      name: row.name,
      honorific: row.honorific,
      gender: row.gender,
      status: summarizeSpeaker(row).status,
      alias: row.aliases,
      links: row.links,
      photo: (await visiblePhoto(context.db, context.photoStorage, [row.id])).get(row.id) ?? null,
      today,
      week,
      lectures: counted.map((lecture) => {
        const place = rowsByLecture.get(lecture.id)!.place;
        return {
          ...lecture,
          place: {
            id: place.id,
            name: place.name,
            kind: place.kind,
            timeZone: place.timeZone,
            location: latLng(place.location),
          },
        };
      }),
      nextOccurrenceDate: nextOccurrenceDate({
        lectures: loaded,
        after: range.until,
        counts: listed,
      }),
    };
  });

/**
 * Light search for picking a Speaker in proposal forms: a case-insensitive part of the name
 * or an alias, or the `search.combined` trigram score for typos. Merged Speakers and
 * Proposed ones from On Hold accounts are left out.
 */
const search = publicProcedure
  .input(z.object({ q: z.string().trim().min(1).max(80) }))
  .output(z.array(SpeakerSummarySchema.extend({ alias: z.array(z.string()) })))
  .handler(async ({ input, context }) => {
    const pattern = `%${input.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const matches = sql<boolean>`(${speakers.name} ILIKE ${pattern}
      OR EXISTS (SELECT 1 FROM unnest(${speakers.aliases}) a WHERE a ILIKE ${pattern}))`;
    const score = speakerScore(withoutHonorific(input.q));
    const rows = await context.db
      .select()
      .from(speakers)
      .where(and(VISIBLE_SPEAKER, sql`(${matches} OR ${score} >= ${THRESHOLD})`))
      .orderBy(desc(matches), desc(score), asc(speakers.name))
      .limit(10);
    return rows.map((speaker) => ({ ...summarizeSpeaker(speaker), alias: speaker.aliases }));
  });

export const speakerRouter = { profile, search };
