import { ORPCError } from "@orpc/server";
import {
  lectureAudience,
  speakerGender,
  lectures,
  lectureSpeakers,
  speakers,
  places,
  type Db,
  type Tx,
} from "@workspace/db";
import { genderFromHonorific } from "@workspace/db/honorifics";
import { localDate, type SchedulePlace } from "@workspace/schedule";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { isAdmin, type User } from "../context.ts";
import { requireLogin } from "../procedures.ts";
import { verifyAdminEntry } from "../proposal/admin-entry.ts";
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

/** `Pattern` from form input, with Indonesian messages. */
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
  /** Only used when the honorific is neutral; otherwise gender is derived from the honorific. */
  gender: z.enum(speakerGender.enumValues).optional(),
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
  /** Existing Speakers (`id`) or new Proposed Speakers (`new`), in order. */
  speakers: z
    .array(z.union([z.object({ id: z.uuid() }), z.object({ new: NewSpeakerSchema })]))
    .max(10, "Maksimal 10 Pemateri"),
  topic: z.string().trim().max(200, "Tema terlalu panjang").optional(),
  audience: z.enum(lectureAudience.enumValues).optional(),
  livestreamUrl: z.url({ protocol: /^https?$/, error: "Link live harus berupa URL" }).optional(),
  notes: z.string().trim().max(500, "Catatan terlalu panjang").optional(),
  /** The User has seen similar Lectures and states this is a different Lecture. */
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
      /** Nothing is saved; offer a Confirmation on these Lectures. */
      z.object({ result: z.literal("duplicate"), duplicates: z.array(SimilarLectureSchema) }),
    ]),
  )
  .handler(async ({ input, context }) => {
    const now = context.clock.now();
    const proposerId = context.user.id;

    for (const speaker of input.speakers) {
      if ("new" in speaker && !genderFromHonorific(speaker.new.honorific) && !speaker.new.gender) {
        throw new ORPCError("BAD_REQUEST", { message: `Pilih gender untuk ${speaker.new.name}` });
      }
    }

    return context.db.transaction(async (tx) => {
      const location = await loadPlace(tx, input.placeId, true);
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
      const newSpeaker = input.speakers.filter((speaker) => "new" in speaker).length;
      await useProposalQuota(tx, context.user, now, 1 + newSpeaker);

      const speakerIds = await prepareSpeakers(tx, input.speakers, { proposer: context.user, now });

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
      await verifyAdminEntry(tx, context.user, "lecture", lectureId);
      return { result: "created" as const, lecture: { id: lectureId } };
    });
  });

/**
 * Location of the Proposal's Place; a Place that is not publicly visible counts as missing. With
 * `lock`, the Place cannot be withdrawn until the transaction ends.
 */
async function loadPlace(db: Db | Tx, id: string, lock = false): Promise<SchedulePlace> {
  const query = db
    .select({ location: places.location, timeZone: places.timeZone })
    .from(places)
    .where(and(eq(places.id, id), VISIBLE_PLACE));
  const [row] = await (lock ? query.for("share") : query);
  if (!row) throw new ORPCError("NOT_FOUND", { message: "Tempat tidak ditemukan" });
  return { ...latLng(row.location), timeZone: row.timeZone };
}

/**
 * Speaker ids in order: existing ones are checked (following merges), new ones are created as
 * Proposed, or as Verified when an Admin enters them.
 */
export async function prepareSpeakers(
  tx: Tx,
  list: ({ id: string } | { new: z.infer<typeof NewSpeakerSchema> })[],
  { proposer, now }: { proposer: User; now: Date },
): Promise<string[]> {
  const existingIds = list.flatMap((speaker) => ("id" in speaker ? [speaker.id] : []));
  const exists = existingIds.length
    ? await tx
        .select({ id: speakers.id, mergedIntoId: speakers.mergedIntoId })
        .from(speakers)
        .where(and(inArray(speakers.id, existingIds), VISIBLE_OR_MERGED_SPEAKER))
        // Locked (in id order) so `withdrawUnusedSpeakers` cannot withdraw one meanwhile.
        .orderBy(asc(speakers.id))
        .for("share")
    : [];
  const target = new Map(exists.map((speaker) => [speaker.id, speaker.mergedIntoId ?? speaker.id]));

  const result: string[] = [];
  for (const speaker of list) {
    if ("id" in speaker) {
      const id = target.get(speaker.id);
      if (!id) throw new ORPCError("BAD_REQUEST", { message: "Pemateri tidak ditemukan" });
      result.push(id);
      continue;
    }
    const { name, honorific, gender, alias } = speaker.new;
    const [next] = await tx
      .insert(speakers)
      .values({
        name,
        honorific: honorific || null,
        gender: genderFromHonorific(honorific) ?? gender!,
        aliases: alias ?? [],
        status: isAdmin(proposer) ? "verified" : "proposed",
        proposerId: proposer.id,
        createdAt: now,
      })
      .returning({ id: speakers.id });
    result.push(next!.id);
  }
  return [...new Set(result)];
}

export const lectureRouter = { propose, checkDuplicates };
