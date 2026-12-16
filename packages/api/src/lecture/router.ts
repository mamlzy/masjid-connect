import { ORPCError } from "@orpc/server";
import { lectures, lectureSpeakers, speakers, places, type Db, type Tx } from "@workspace/db";
import { genderFromHonorific } from "@workspace/db/honorifics";
import { localDate, type SchedulePlace } from "@workspace/schedule";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { requireLogin } from "../procedures.ts";
import { useProposalQuota } from "../proposal/quota.ts";
import { VISIBLE_PLACE, VISIBLE_OR_MERGED_SPEAKER, latLng } from "../visibility.ts";
import { findSimilarLectures, SimilarLectureSchema } from "./duplicates.ts";
import { DaySchema, PrayerNameSchema } from "./schema.ts";

const unique = <T>(xs: T[]) => [...new Set(xs)];

const DayInputSchema = z.enum(DaySchema.options, { error: "Hari tidak valid" });
const WeeksOfMonthSchema = z
  .number()
  .int()
  .min(1, "Pekan ke-N hanya 1 sampai 5")
  .max(5, "Pekan ke-N hanya 1 sampai 5");

/** `Pola` dari isian form, dengan pesan berbahasa Indonesia. */
const PatternInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("weekly"),
    days: z.array(DayInputSchema).min(1, "Pilih minimal satu hari").transform(unique),
  }),
  z.object({
    kind: z.literal("monthly"),
    day: DayInputSchema,
    weeksOfMonth: z.array(WeeksOfMonthSchema).min(1, "Pilih minimal satu pekan").transform(unique),
  }),
  z.object({ kind: z.literal("one_off"), date: z.iso.date({ error: "Tanggal tidak valid" }) }),
]);

const TimingInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("fixed"),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Jam tidak valid"),
  }),
  z.object({
    kind: z.literal("after_prayer"),
    prayer: z.enum(PrayerNameSchema.options, { error: "Sholat tidak valid" }),
  }),
]);

export const NewSpeakerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nama Pemateri wajib diisi")
    .max(100, "Nama Pemateri terlalu panjang"),
  honorific: z.string().trim().max(40, "Gelar terlalu panjang").optional(),
  /** Hanya dipakai bila gelarnya netral; selain itu gender diturunkan dari gelar. */
  gender: z.enum(["male", "female"]).optional(),
  alias: z
    .array(z.string().trim().min(1, "Alias tidak boleh kosong").max(100))
    .max(10, "Maksimal 10 alias")
    .optional(),
});

export const LectureProposalSchema = z.object({
  placeId: z.uuid(),
  title: z.string().trim().min(1, "Judul wajib diisi").max(120, "Judul terlalu panjang"),
  pattern: PatternInputSchema,
  timing: TimingInputSchema,
  /** Pemateri yang sudah ada (`id`) atau Usulan Pemateri baru (`baru`), sesuai urutan. */
  speakers: z
    .array(z.union([z.object({ id: z.uuid() }), z.object({ new: NewSpeakerSchema })]))
    .max(10, "Maksimal 10 Pemateri"),
  topic: z.string().trim().max(200, "Tema terlalu panjang").optional(),
  audience: z.enum(["general", "women", "men"]).optional(),
  livestreamUrl: z.url({ protocol: /^https?$/, error: "Link live harus berupa URL" }).optional(),
  notes: z.string().trim().max(500, "Catatan terlalu panjang").optional(),
  /** Pengguna sudah melihat Kajian yang mirip dan menyatakan ini Kajian lain. */
  notDuplicate: z.boolean().optional(),
});

const PlacePatternTimingSchema = LectureProposalSchema.pick({
  placeId: true,
  pattern: true,
  timing: true,
});

const checkDuplicates = requireLogin
  .input(PlacePatternTimingSchema)
  .output(z.array(SimilarLectureSchema))
  .handler(async ({ input, context }) => {
    const location = await loadPlace(context.db, input.placeId);
    return findSimilarLectures(context.db, input, location, context.clock.now());
  });

const propose = requireLogin
  .input(LectureProposalSchema)
  .output(
    z.discriminatedUnion("result", [
      z.object({ result: z.literal("created"), lecture: z.object({ id: z.uuid() }) }),
      /** Tidak ada yang disimpan; tawarkan Konfirmasi atas Kajian ini. */
      z.object({ result: z.literal("duplicate"), duplicates: z.array(SimilarLectureSchema) }),
    ]),
  )
  .handler(async ({ input, context }) => {
    const now = context.clock.now();
    const proposerId = context.user.id;

    for (const p of input.speakers) {
      if ("new" in p && !genderFromHonorific(p.new.honorific) && !p.new.gender) {
        throw new ORPCError("BAD_REQUEST", { message: `Pilih gender untuk ${p.new.name}` });
      }
    }

    return context.db.transaction(async (tx) => {
      const location = await loadPlace(tx, input.placeId);
      if (
        input.pattern.kind === "one_off" &&
        input.pattern.date < localDate(now, location.timeZone)
      ) {
        throw new ORPCError("BAD_REQUEST", { message: "Tanggal sudah lewat" });
      }
      if (!input.notDuplicate) {
        const duplicates = await findSimilarLectures(tx, input, location, now);
        if (duplicates.length) return { result: "duplicate" as const, duplicates };
      }
      const newSpeaker = input.speakers.filter((p) => "new" in p).length;
      await useProposalQuota(tx, context.user, now, 1 + newSpeaker);

      const speakerIds = await prepareSpeakers(tx, input.speakers, { proposerId, now });

      const [row] = await tx
        .insert(lectures)
        .values({
          placeId: input.placeId,
          kind: input.pattern.kind === "one_off" ? "one_off" : "recurring",
          pattern: input.pattern,
          timing: input.timing,
          title: input.title,
          topic: input.topic || null,
          audience: input.audience ?? "general",
          livestreamUrl: input.livestreamUrl || null,
          notes: input.notes || null,
          status: "proposed",
          proposerId,
          createdAt: now,
        })
        .returning({ id: lectures.id });
      const lectureId = row!.id;

      if (speakerIds.length) {
        await tx.insert(lectureSpeakers).values(
          speakerIds.map((speakerId, order) => ({
            lectureId,
            speakerId,
            position: order,
          })),
        );
      }
      return { result: "created" as const, lecture: { id: lectureId } };
    });
  });

/** Lokasi Tempat tujuan Usulan; Tempat yang tidak tampil ke publik dianggap tidak ada. */
async function loadPlace(db: Db | Tx, id: string): Promise<SchedulePlace> {
  const [row] = await db
    .select({ location: places.location, timeZone: places.timeZone })
    .from(places)
    .where(and(eq(places.id, id), VISIBLE_PLACE));
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
  return { ...latLng(row.location), timeZone: row.timeZone };
}

/** Id Pemateri sesuai urutan: yang ada dicek (hasil gabungan diikuti), yang baru dibuat sebagai Usulan. */
export async function prepareSpeakers(
  tx: Tx,
  list: ({ id: string } | { new: z.infer<typeof NewSpeakerSchema> })[],
  { proposerId, now }: { proposerId: string; now: Date },
): Promise<string[]> {
  const existingIds = list.flatMap((p) => ("id" in p ? [p.id] : []));
  const exists = existingIds.length
    ? await tx
        .select({ id: speakers.id, mergedIntoId: speakers.mergedIntoId })
        .from(speakers)
        .where(and(inArray(speakers.id, existingIds), VISIBLE_OR_MERGED_SPEAKER))
    : [];
  const target = new Map(exists.map((p) => [p.id, p.mergedIntoId ?? p.id]));

  const result: string[] = [];
  for (const p of list) {
    if ("id" in p) {
      const id = target.get(p.id);
      if (!id) throw new ORPCError("BAD_REQUEST", { message: "Pemateri tidak ditemukan" });
      result.push(id);
      continue;
    }
    const { name, honorific, gender, alias } = p.new;
    const [next] = await tx
      .insert(speakers)
      .values({
        name,
        honorific: honorific || null,
        gender: genderFromHonorific(honorific) ?? gender!,
        aliases: alias ?? [],
        status: "proposed",
        proposerId,
        createdAt: now,
      })
      .returning({ id: speakers.id });
    result.push(next!.id);
  }
  return [...new Set(result)];
}

export const lectureRouter = { propose, checkDuplicates };
