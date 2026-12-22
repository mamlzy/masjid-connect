import { ORPCError } from "@orpc/server";
import {
  placeKind,
  osmElementType,
  placeFacility,
  placeStatus,
  lectures,
  lectureSpeakers,
  speakers,
  places,
} from "@workspace/db";
import {
  addDays,
  localDate,
  NEXT_OCCURRENCE_DAY_LIMIT,
  nextOccurrenceDate,
  nextPrayer,
  PRAYERS,
  prayerSchedule,
  weekOf,
} from "@workspace/schedule";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { placeFollowerCount } from "../follow/router.ts";
import { loadLecture, occurrencesWithin, summarizeSpeaker } from "../lecture/occurrences.ts";
import {
  DaySchema,
  TimeSchema,
  LectureWithOccurrencesSchema,
  PrayerNameSchema,
  SpeakerSummarySchema,
  DateSchema,
  TimeZoneSchema,
  VisibilityStatusSchema,
} from "../lecture/schema.ts";
import { publicProcedure } from "../procedures.ts";
import {
  VISIBLE_LECTURE,
  VISIBLE_SPEAKER,
  VISIBLE_PLACE,
  visibilityStatus,
  latLng,
} from "../visibility.ts";
import { placeProposalRouter } from "./proposal.ts";

export const OsmTypeSchema = z.enum(osmElementType.enumValues);

export const PlaceSchema = z.object({
  id: z.uuid(),
  kind: z.enum(placeKind.enumValues),
  name: z.string(),
  address: z.string().nullable(),
  location: z.object({ lng: z.number(), lat: z.number() }),
  timeZone: TimeZoneSchema,
  status: z.enum(placeStatus.enumValues),
  /** OpenStreetMap origin, for imported Places. */
  osm: z.object({ type: OsmTypeSchema, id: z.number().int() }).nullable(),
  /** The `wikimedia_commons` tag (File:… or Category:…), source of Archive Photos. */
  commonsRef: z.string().nullable(),
});

export type Place = z.infer<typeof PlaceSchema>;

export const FacilitySchema = z.enum(placeFacility.enumValues);

export const PlaceDetailSchema = PlaceSchema.extend({
  status: VisibilityStatusSchema,
  /** To confirm this content; see `confirmation.give`. */
  revision: z.number().int(),
  /** Empty means no facility info yet. */
  facilities: z.array(FacilitySchema),
  /** Number of Users following this Place. */
  followerCount: z.number().int(),
  /** Today's date at the Place (by the context clock). */
  today: DateSchema,
  /** Monday to Sunday of the requested week. */
  week: z.array(z.object({ date: DateSchema, day: DaySchema })),
  /** Lectures with Occurrences in that week, with their Occurrences (Exceptions applied). */
  lectures: z.array(LectureWithOccurrencesSchema),
  /**
   * Date of the first non-cancelled Occurrence after that week, at most
   * NEXT_OCCURRENCE_DAY_LIMIT days ahead.
   */
  nextOccurrenceDate: DateSchema.nullable(),
  /** Speakers of every visible Lecture at this Place (not just this week), by name. */
  speakers: z.array(SpeakerSummarySchema),
  prayer: z.object({
    /** Today's prayer times at the Place's location, Subuh to Isya. */
    today: z.array(z.object({ prayer: PrayerNameSchema, time: TimeSchema })),
    /** First prayer after the context time (after Isya: tomorrow's Subuh). */
    next: z.object({ prayer: PrayerNameSchema, date: DateSchema, time: TimeSchema }),
  }),
});

const detail = publicProcedure
  .input(
    z.object({
      id: z.uuid(),
      /** Any date in the requested week; defaults to today at the Place. */
      date: DateSchema.optional(),
    }),
  )
  .output(PlaceDetailSchema)
  .handler(async ({ input, context }) => {
    // Rejected Places (or Proposed ones from On Hold accounts) are hidden from the public.
    const [row] = await context.db
      .select()
      .from(places)
      .where(and(eq(places.id, input.id), VISIBLE_PLACE));
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });

    const location = latLng(row.location);
    const placeSchedule = { ...location, timeZone: row.timeZone };
    const today = localDate(context.clock.now(), row.timeZone);
    const week = weekOf(input.date ?? today);
    const range = { from: week[0]!.date, until: week[6]!.date };

    const lectureRow = await context.db
      .select()
      .from(lectures)
      .where(and(eq(lectures.placeId, row.id), VISIBLE_LECTURE));
    const loaded = await loadLecture(
      context.db,
      lectureRow.map((lecture) => ({ lecture, place: placeSchedule })),
      { from: range.from, until: addDays(range.until, NEXT_OCCURRENCE_DAY_LIMIT) },
    );

    const speakersHere = await context.db
      .selectDistinct({ speakers })
      .from(lectureSpeakers)
      .innerJoin(lectures, eq(lectureSpeakers.lectureId, lectures.id))
      .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
      .where(and(eq(lectures.placeId, row.id), VISIBLE_LECTURE, VISIBLE_SPEAKER))
      .orderBy(asc(speakers.name), asc(speakers.id));

    const prayerTimesToday = prayerSchedule(placeSchedule, today);
    const next = nextPrayer(placeSchedule, context.clock.now());

    return {
      id: row.id,
      kind: row.kind,
      name: row.name,
      address: row.address,
      location,
      timeZone: row.timeZone,
      status: visibilityStatus(row.status),
      revision: row.revision,
      osm: osmRef(row),
      commonsRef: row.commonsRef,
      facilities: row.facilities,
      followerCount: await placeFollowerCount(context.db, row.id),
      today,
      week,
      lectures: occurrencesWithin(loaded, range),
      nextOccurrenceDate: nextOccurrenceDate({ lectures: loaded, after: range.until }),
      speakers: speakersHere.map((r) => summarizeSpeaker(r.speakers)),
      prayer: {
        today: PRAYERS.map((prayer) => ({ prayer, time: prayerTimesToday[prayer].time })),
        next: { prayer: next.prayer, date: next.date, time: next.time },
      },
    };
  });

function osmRef(row: typeof places.$inferSelect): Place["osm"] {
  return row.osmType && row.osmId !== null ? { type: row.osmType, id: row.osmId } : null;
}

/** An imported Place by its source OSM element (e.g. from an openstreetmap.org link). */
const fromOsm = publicProcedure
  .input(z.object({ type: OsmTypeSchema, id: z.number().int().positive() }))
  .output(PlaceSchema)
  .handler(async ({ input, context }) => {
    const [row] = await context.db
      .select()
      .from(places)
      .where(and(eq(places.osmType, input.type), eq(places.osmId, input.id), VISIBLE_PLACE));
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
    return {
      id: row.id,
      kind: row.kind,
      name: row.name,
      address: row.address,
      location: latLng(row.location),
      timeZone: row.timeZone,
      status: row.status,
      osm: osmRef(row),
      commonsRef: row.commonsRef,
    };
  });

export const placeRouter = { detail, fromOsm, ...placeProposalRouter };
