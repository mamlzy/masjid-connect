import { ORPCError } from "@orpc/server";
import { lectures, lectureSpeakers, speakers, exceptions, places } from "@workspace/db";
import { weekOf, localDate } from "@workspace/schedule";
import { and, arrayContains, asc, between, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { lectureWithOccurrences, summarizeSpeaker } from "../lecture/occurrences.ts";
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
  /** Link resmi (YouTube, Instagram, ...). */
  links: z.array(z.string()),
  /** Foto yang disetujui Admin; null = tampilkan placeholder sesuai gender. */
  photo: z.string().nullable(),
  /** Tanggal hari ini (WIB, menurut jam konteks). */
  today: DateSchema,
  /** Senin sampai Ahad pekan yang diminta. */
  week: z.array(z.object({ date: DateSchema, day: DaySchema })),
  /** Kajian yang ia isi dengan Sesi di pekan itu (Perubahan sudah diterapkan), urut Sesi pertama. */
  lectures: z.array(
    LectureWithOccurrencesSchema.extend({
      place: z.object({
        id: z.uuid(),
        name: z.string(),
        kind: z.enum(["mosque", "musalla", "building", "open_space"]),
        timeZone: TimeZoneSchema,
        location: z.object({ lng: z.number(), lat: z.number() }),
      }),
    }),
  ),
});

const profile = publicProcedure
  .input(
    z.object({
      id: z.uuid(),
      /** Tanggal mana pun dalam pekan yang diminta; default hari ini (WIB). */
      date: DateSchema.optional(),
    }),
  )
  .output(SpeakerProfileSchema)
  .handler(async ({ input, context }) => {
    // Link lama ke Pemateri yang sudah digabung memberi profil tujuannya (id berbeda).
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

    // Kajian yang ia isi menurut pola, ditambah Kajian lain yang pekan ini ia isi
    // sebagai Pemateri pengganti.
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
          between(exceptions.occurrenceDate, range.from, range.until),
          VISIBLE_EXCEPTION,
          VISIBLE_LECTURE_AND_PLACE,
        ),
      );
    const line = new Map([...ownOnly, ...replacing].map((b) => [b.lecture.id, b]));

    const theyFilled = (list: { id: string }[] | null) => !!list?.some((p) => p.id === row.id);
    const counted = (
      await lectureWithOccurrences(
        context.db,
        [...line.values()].map((b) => ({
          lecture: b.lecture,
          place: { ...latLng(b.place.location), timeZone: b.place.timeZone },
        })),
        range,
      )
    )
      // Sesi yang ia isi, atau yang semestinya ia isi tapi digantikan (tampil dicoret).
      .map((k) => ({
        ...k,
        occurrences: k.occurrences.filter(
          (s) => theyFilled(s.speakers) || theyFilled(s.originalSpeakers),
        ),
      }))
      .filter((k) => k.occurrences.length > 0)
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
      lectures: counted.map((k) => {
        const t = line.get(k.id)!.place;
        return {
          ...k,
          place: {
            id: t.id,
            name: t.name,
            kind: t.kind,
            timeZone: t.timeZone,
            location: latLng(t.location),
          },
        };
      }),
    };
  });

/**
 * Pencarian ringan untuk memilih Pemateri di form Usulan: potongan nama atau alias
 * (tanpa beda huruf besar/kecil), atau skor trigram `cari.gabungan` untuk salah ketik.
 * Pemateri yang sudah digabung dan Usulan akun Ditahan tidak ikut.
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
    return rows.map((p) => ({ ...summarizeSpeaker(p), alias: p.aliases }));
  });

export const speakerRouter = { profile, search };
