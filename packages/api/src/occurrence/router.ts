import { places } from "@workspace/db";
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

/** Tempat sejauh ini dari titik pusat masih dianggap "di sekitar". */
export const NEARBY_RADIUS_METERS = 20_000;

const LocationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/** Titik pusat pencarian: koordinat dari browser, atau kota pilihan bila izin lokasi ditolak. */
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
    kind: z.enum(["mosque", "musalla", "building", "open_space"]),
    name: z.string(),
    address: z.string().nullable(),
    location: LocationSchema,
    timeZone: TimeZoneSchema,
    status: VisibilityStatusSchema,
  }),
  /** Jarak garis lurus dari titik pusat. */
  distanceMeters: z.number(),
});

export type NearbyOccurrence = z.infer<typeof NearbyOccurrenceSchema>;

const nearby = publicProcedure
  .input(
    z.object({
      from: FromSchema,
      /** Default: hari ini di titik pusat. */
      date: DateSchema.optional(),
      filter: OccurrenceFilterSchema.optional(),
    }),
  )
  .output(
    z.object({
      /** Titik pusat yang dipakai, dengan zona waktunya. */
      center: LocationSchema.extend({ timeZone: TimeZoneSchema }),
      date: DateSchema,
      /** Sholat pertama setelah jam konteks di titik pusat; `waktu` ISO untuk hitung mundur. */
      nextPrayer: z.object({
        prayer: PrayerNameSchema,
        date: DateSchema,
        time: TimeSchema,
        at: z.iso.datetime(),
      }),
      /** "Sebentar lagi di dekatmu": Sesi pertama yang belum dimulai dan tidak libur. */
      highlight: NearbyOccurrenceSchema.nullable(),
      /** Urut jam mulai, lalu jarak. Termasuk yang sudah dimulai dan yang libur. */
      occurrences: z.array(NearbyOccurrenceSchema),
    }),
  )
  .handler(async ({ input, context }) => {
    const center = centerPoint(input.from);
    const point = sql`ST_SetSRID(ST_MakePoint(${center.lng}, ${center.lat}), 4326)::geography`;

    // Di luar Indonesia (misal laut lepas jauh) anggap WIB.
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
      (s) => !s.occurrence.cancelled && new Date(s.occurrence.start) > now,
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

/** Sesi yang ditampilkan bottom sheet Peta, paling banyak sekian. */
const MAX_AREA_OCCURRENCES = 50;

/** Sesi di area Peta yang terlihat, tanpa jarak (tidak ada titik pusat). */
export const AreaOccurrenceSchema = NearbyOccurrenceSchema.omit({ distanceMeters: true });

/**
 * Bottom sheet Peta: jumlah dan daftar Sesi di bounding box yang terlihat, dengan filter
 * chip yang sama dengan pin. Chip "Hari ini" (default) memakai hari ini; tanpa chip itu,
 * tujuh hari ke depan. "Hari ini" mengikuti zona waktu titik tengah area.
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
      /** Semua Sesi yang cocok, termasuk yang tidak muat di `sesi`. */
      count: z.number().int(),
      /** Urut jam mulai; paling banyak 50. */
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
      occurrences: occurrences
        .slice(0, MAX_AREA_OCCURRENCES)
        .map((s) => ({ occurrence: s.occurrence, lecture: s.lecture, place: s.place })),
    };
  });

function centerPoint(from: z.infer<typeof FromSchema>) {
  if (from.kind === "coordinates") return { lat: from.lat, lng: from.lng };
  const { center } = CITIES.find((k) => k.id === from.city)!;
  return latLng(center);
}

export const occurrenceRouter = { nearby, inArea };
