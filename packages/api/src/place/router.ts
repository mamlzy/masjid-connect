import { ORPCError } from "@orpc/server";
import { lectures, lectureSpeakers, speakers, places } from "@workspace/db";
import { prayerSchedule, weekOf, PRAYERS, nextPrayer, localDate } from "@workspace/schedule";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { placeFollowerCount } from "../follow/router.ts";
import { lectureWithOccurrences, summarizeSpeaker } from "../lecture/occurrences.ts";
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

export const OsmTypeSchema = z.enum(["node", "way", "relation"]);

export const PlaceSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["mosque", "musalla", "building", "open_space"]),
  name: z.string(),
  address: z.string().nullable(),
  location: z.object({ lng: z.number(), lat: z.number() }),
  timeZone: TimeZoneSchema,
  status: z.enum(["proposed", "verified", "rejected"]),
  /** Asal OpenStreetMap, untuk Tempat hasil impor. */
  osm: z.object({ type: OsmTypeSchema, id: z.number().int() }).nullable(),
  /** Tag `wikimedia_commons` (File:… atau Category:…), sumber Foto Arsip. */
  commonsRef: z.string().nullable(),
});

export type Place = z.infer<typeof PlaceSchema>;

export const FacilitySchema = z.enum([
  "motorcycle_parking",
  "car_parking",
  "womens_area",
  "air_conditioning",
  "ablution_area",
]);

export const PlaceDetailSchema = PlaceSchema.extend({
  status: VisibilityStatusSchema,
  /** Kosong berarti belum ada info fasilitas. */
  facilities: z.array(FacilitySchema),
  /** Jumlah Pengguna yang mengikuti Tempat ini. */
  followerCount: z.number().int(),
  /** Tanggal hari ini di Tempat (menurut jam konteks). */
  today: DateSchema,
  /** Senin sampai Ahad pekan yang diminta. */
  week: z.array(z.object({ date: DateSchema, day: DaySchema })),
  /** Kajian yang punya Sesi di pekan itu, beserta Sesi-nya (Perubahan sudah diterapkan). */
  lectures: z.array(LectureWithOccurrencesSchema),
  /** Pemateri semua Kajian yang tampil di Tempat ini (bukan hanya pekan ini), urut nama. */
  speakers: z.array(SpeakerSummarySchema),
  prayer: z.object({
    /** Jadwal sholat hari ini di lokasi Tempat, Subuh sampai Isya. */
    today: z.array(z.object({ prayer: PrayerNameSchema, time: TimeSchema })),
    /** Sholat pertama setelah jam konteks (selepas Isya: Subuh esok). */
    next: z.object({ prayer: PrayerNameSchema, date: DateSchema, time: TimeSchema }),
  }),
});

const detail = publicProcedure
  .input(
    z.object({
      id: z.uuid(),
      /** Tanggal mana pun dalam pekan yang diminta; default hari ini di Tempat. */
      date: DateSchema.optional(),
    }),
  )
  .output(PlaceDetailSchema)
  .handler(async ({ input, context }) => {
    // Tempat Ditolak (atau Usulan akun Ditahan) disembunyikan dari publik.
    const [row] = await context.db
      .select()
      .from(places)
      .where(and(eq(places.id, input.id), VISIBLE_PLACE));
    if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });

    const location = latLng(row.location);
    const placeSchedule = { ...location, timeZone: row.timeZone };
    const today = localDate(context.clock.now(), row.timeZone);
    const week = weekOf(input.date ?? today);

    const lectureRow = await context.db
      .select()
      .from(lectures)
      .where(and(eq(lectures.placeId, row.id), VISIBLE_LECTURE));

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
      osm: osmRef(row),
      commonsRef: row.commonsRef,
      facilities: row.facilities,
      followerCount: await placeFollowerCount(context.db, row.id),
      today,
      week,
      lectures: await lectureWithOccurrences(
        context.db,
        lectureRow.map((k) => ({ lecture: k, place: placeSchedule })),
        { from: week[0]!.date, until: week[6]!.date },
      ),
      speakers: speakersHere.map((r) => summarizeSpeaker(r.speakers)),
      prayer: {
        today: PRAYERS.map((s) => ({ prayer: s, time: prayerTimesToday[s].time })),
        next: { prayer: next.prayer, date: next.date, time: next.time },
      },
    };
  });

function osmRef(row: typeof places.$inferSelect): Place["osm"] {
  return row.osmType && row.osmId !== null ? { type: row.osmType, id: row.osmId } : null;
}

/** Tempat hasil impor menurut elemen OSM asalnya (misal dari tautan openstreetmap.org). */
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
