import { placeKind, places } from "@workspace/db";
import { CITIES, CITY_IDS } from "@workspace/db/cities";
import { nextPrayer, localDate } from "@workspace/schedule";
import { sql } from "drizzle-orm";
import { z } from "zod";

import {
  TimeSchema,
  LectureWithOccurrencesSchema,
  PrayerNameSchema,
  OccurrenceSchema,
  DateSchema,
  TimeZoneSchema,
  VisibilityStatusSchema,
} from "../lecture/schema.ts";
import { ValidMapBoundsSchema, inBounds, mapRange } from "../map/router.ts";
import { publicProcedure } from "../procedures.ts";
import { timeZoneFromCoordinates } from "../time-zone.ts";
import { latLng } from "../visibility.ts";
import { OccurrenceFilterSchema } from "./filter.ts";
import { findOccurrences } from "./find.ts";

/** Places up to this far from the center point still count as "nearby". */
export const NEARBY_RADIUS_METERS = 20_000;

const LocationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** Search center point: coordinates from the browser, or the chosen city if location permission is denied. */
export const FromSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("coordinates"), ...LocationSchema.shape }),
  z.object({ kind: z.literal("city"), city: z.enum(CITY_IDS) }),
]);

export const LectureSummarySchema = LectureWithOccurrencesSchema.omit({ occurrences: true });

export const NearbyOccurrenceSchema = z.object({
  occurrence: OccurrenceSchema,
  lecture: LectureSummarySchema,
  place: z.object({
    id: z.uuid(),
    kind: z.enum(placeKind.enumValues),
    name: z.string(),
    address: z.string().nullable(),
    location: LocationSchema,
    timeZone: TimeZoneSchema,
    status: VisibilityStatusSchema,
  }),
  /** Straight-line distance from the center point. */
  distanceMeters: z.number(),
});

export type NearbyOccurrence = z.infer<typeof NearbyOccurrenceSchema>;

const nearby = publicProcedure
  .input(
    z.object({
      from: FromSchema,
      /** Default: today at the center point. */
      date: DateSchema.optional(),
      filter: OccurrenceFilterSchema.optional(),
    }),
  )
  .output(
    z.object({
      /** The center point used, with its time zone. */
      center: LocationSchema.extend({ timeZone: TimeZoneSchema }),
      date: DateSchema,
      /** First prayer after the context time at the center point; ISO `at` for the countdown. */
      nextPrayer: z.object({
        prayer: PrayerNameSchema,
        date: DateSchema,
        time: TimeSchema,
        at: z.iso.datetime(),
      }),
      /** "Sebentar lagi di dekatmu" ("soon near you"): the first Occurrence not yet started and not cancelled. */
      highlight: NearbyOccurrenceSchema.nullable(),
      /** By start time, then distance. Includes started and cancelled ones. */
      occurrences: z.array(NearbyOccurrenceSchema),
    }),
  )
  .handler(async ({ input, context }) => {
    const center = centerPoint(input.from);
    const point = sql`ST_SetSRID(ST_MakePoint(${center.lng}, ${center.lat}), 4326)::geography`;

    // Outside Indonesia (e.g. far out at sea), assume WIB.
    const zone = timeZoneFromCoordinates(center.lat, center.lng) ?? "WIB";
    const now = context.clock.now();
    const date = input.date ?? localDate(now, zone);
    const prayer = nextPrayer({ ...center, timeZone: zone }, now);
    const found = await findOccurrences(context.db, {
      atPlace: sql`ST_DWithin(${places.location}::geography, ${point}, ${NEARBY_RADIUS_METERS})`,
      range: { from: date, until: date },
      filter: input.filter,
      point,
    });
    const highlight = found.find(
      (occurrence) =>
        !occurrence.occurrence.cancelled && new Date(occurrence.occurrence.start) > now,
    );

    return {
      center: { ...center, timeZone: zone },
      date,
      nextPrayer: {
        prayer: prayer.prayer,
        date: prayer.date,
        time: prayer.time,
        at: prayer.at.toISOString(),
      },
      highlight: highlight ?? null,
      occurrences: found,
    };
  });

/** At most this many Occurrences are shown in the Map bottom sheet. */
const MAX_AREA_OCCURRENCES = 50;

/** An Occurrence in the visible Map area, without distance (there is no center point). */
export const AreaOccurrenceSchema = NearbyOccurrenceSchema.omit({ distanceMeters: true });

/**
 * Map bottom sheet: count and list of Occurrences in the visible bounding box, with the
 * same filter chips as the pins. The "Hari ini" (today) chip (default) uses today; without
 * it, the next seven days. "Today" follows the time zone of the area's center.
 */
const inArea = publicProcedure
  .input(
    z.object({
      bounds: ValidMapBoundsSchema,
      today: z.boolean().default(true),
      filter: OccurrenceFilterSchema.optional(),
    }),
  )
  .output(
    z.object({
      from: DateSchema,
      until: DateSchema,
      /** All matching Occurrences, including those that do not fit in `occurrences`. */
      count: z.number().int(),
      /** By start time; at most 50. */
      occurrences: z.array(AreaOccurrenceSchema),
    }),
  )
  .handler(async ({ input, context }) => {
    const range = mapRange(input.bounds, input.today, context.clock.now());
    const occurrences = await findOccurrences(context.db, {
      atPlace: inBounds(input.bounds),
      range,
      filter: input.filter,
    });
    return {
      ...range,
      count: occurrences.length,
      occurrences: occurrences.slice(0, MAX_AREA_OCCURRENCES).map((occurrence) => ({
        occurrence: occurrence.occurrence,
        lecture: occurrence.lecture,
        place: occurrence.place,
      })),
    };
  });

function centerPoint(from: z.infer<typeof FromSchema>) {
  if (from.kind === "coordinates") return { lat: from.lat, lng: from.lng };
  const { center } = CITIES.find((city) => city.id === from.city)!;
  return latLng(center);
}

export const occurrenceRouter = { nearby, inArea };
