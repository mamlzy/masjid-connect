import { isDeepStrictEqual } from "node:util";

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
import { localDate, type Pattern, type SchedulePlace } from "@workspace/schedule";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { isAdmin, type User } from "../context.ts";
import { requireLogin } from "../procedures.ts";
import { verifyAdminEntry } from "../proposal/admin-entry.ts";
import { lockForCorrection, unchanged } from "../proposal/correct.ts";
import { useProposalQuota } from "../proposal/quota.ts";
import { startNewRevision } from "../proposal/revision.ts";
import { withdrawUnusedSpeakers } from "../speaker/unused.ts";
import {
  VISIBLE_PLACE,
  VISIBLE_OR_MERGED_SPEAKER,
  VISIBLE_SPEAKER,
  latLng,
} from "../visibility.ts";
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

/** Every field of a Lecture still Proposed, except its Place; an empty optional field is cleared. */
export const LectureCorrectionSchema = LectureProposalSchema.omit({ placeId: true }).extend({
  id: z.uuid(),
});

const checkDuplicates = requireLogin
  .input(
    LectureProposalSchema.pick({ placeId: true, pattern: true, timing: true }).extend({
      /** The Lecture being corrected, which is not a duplicate of itself. */
      exceptId: z.uuid().optional(),
    }),
  )
  .output(z.array(SimilarLectureSchema))
  .handler(async ({ input, context }) => {
    const location = await loadPlace(context.db, input.placeId);
    return findSimilarLectures(context.db, input, location, context.clock.now(), input.exceptId);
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

    requireSpeakerGender(input.speakers);

    return context.db.transaction(async (tx) => {
      const location = await loadPlace(tx, input.placeId, true);
      requireNotPast(input.pattern, location, now);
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
          ...lectureColumns(input),
          status: "proposed",
          proposerId,
          createdAt: now,
        })
        .returning({ id: lectures.id });
      const lectureId = row!.id;

      await saveSpeakers(tx, lectureId, speakerIds);
      await verifyAdminEntry(tx, context.user, "lecture", lectureId);
      return { result: "created" as const, lecture: { id: lectureId } };
    });
  });

/**
 * Corrects the User's own Lecture while it is still Proposed. The change applies right away and
 * Confirmations start again from zero, because they were about the old data. It announces
 * nothing to followers. Only new Speakers use the daily quota.
 */
const updateProposed = requireLogin
  .input(LectureCorrectionSchema)
  .output(
    z.discriminatedUnion("result", [
      z.object({ result: z.literal("updated"), lecture: z.object({ id: z.uuid() }) }),
      /** Nothing is saved; the corrected data resembles these Lectures. */
      z.object({ result: z.literal("duplicate"), duplicates: z.array(SimilarLectureSchema) }),
    ]),
  )
  .handler(async ({ input, context }) => {
    const now = context.clock.now();
    const { id } = input;
    const userId = context.user.id;
    requireSpeakerGender(input.speakers);

    return context.db.transaction(async (tx) => {
      await lockForCorrection(tx, { kind: "lecture", id, userId });
      const [row] = await tx.select().from(lectures).where(eq(lectures.id, id));
      const lecture = row!;
      const currentSpeakers = await tx
        .select({ id: speakers.id, visible: sql<boolean>`${VISIBLE_SPEAKER}` })
        .from(lectureSpeakers)
        .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
        .where(eq(lectureSpeakers.lectureId, id))
        .orderBy(asc(lectureSpeakers.position));

      const columns = lectureColumns(input);
      const newSpeaker = input.speakers.filter((speaker) => "new" in speaker).length;
      const speakersChanged =
        newSpeaker > 0 ||
        !isDeepStrictEqual(
          await existingSpeakerIds(tx, input.speakers as { id: string }[]),
          currentSpeakers.filter((speaker) => speaker.visible).map((speaker) => speaker.id),
        );
      if (!speakersChanged && !columnsChanged(lecture, columns)) throw unchanged();

      const location = await loadPlace(tx, lecture.placeId);
      requireNotPast(input.pattern, location, now);
      if (!input.notDuplicate) {
        const fields = { ...input, placeId: lecture.placeId };
        const duplicates = await findSimilarLectures(tx, fields, location, now, id);
        if (duplicates.length) return { result: "duplicate" as const, duplicates };
      }
      if (newSpeaker) await useProposalQuota(tx, context.user, now, newSpeaker);

      await tx.update(lectures).set(columns).where(eq(lectures.id, id));
      if (speakersChanged) {
        const speakerIds = await prepareSpeakers(tx, input.speakers, {
          proposer: context.user,
          now,
        });
        // The proposer cannot see hidden Speakers, so leaving them out does not remove them.
        const hidden = currentSpeakers.filter((speaker) => !speaker.visible);
        await tx.delete(lectureSpeakers).where(eq(lectureSpeakers.lectureId, id));
        await saveSpeakers(tx, id, [...speakerIds, ...hidden.map((speaker) => speaker.id)]);
        await withdrawUnusedSpeakers(
          tx,
          userId,
          currentSpeakers.map((speaker) => speaker.id),
        );
      }
      await startNewRevision(tx, "lecture", id);
      return { result: "updated" as const, lecture: { id } };
    });
  });

/** A One-off Lecture cannot be entered for a date that has passed at its Place. */
function requireNotPast(pattern: Pattern, { timeZone }: SchedulePlace, now: Date): void {
  if (pattern.kind === "one_off" && pattern.date < localDate(now, timeZone)) {
    throw new ORPCError("BAD_REQUEST", { message: "Tanggal sudah lewat" });
  }
}

/** The `lectures` columns for the fields a User fills in; empty optional ones become null. */
function lectureColumns(input: Omit<z.infer<typeof LectureProposalSchema>, "placeId">) {
  return {
    kind: input.pattern.kind === "one_off" ? "one_off" : "recurring",
    pattern: input.pattern,
    timing: input.timing,
    title: input.title,
    topic: input.topic || null,
    audience: input.audience ?? "general",
    livestreamUrl: input.livestreamUrl || null,
    notes: input.notes || null,
  } satisfies Partial<typeof lectures.$inferInsert>;
}

/** The pattern with its days or weeks in a fixed order, to compare two patterns. */
function sortedPattern(pattern: Pattern): Pattern {
  if (pattern.kind === "weekly") return { ...pattern, days: pattern.days.toSorted() };
  if (pattern.kind === "one_off") return pattern;
  return { ...pattern, weeksOfMonth: pattern.weeksOfMonth.toSorted() };
}

/** Whether the new values differ from the saved Lecture; the order of days or weeks is ignored. */
function columnsChanged(
  lecture: typeof lectures.$inferSelect,
  columns: ReturnType<typeof lectureColumns>,
): boolean {
  return Object.entries({ ...columns, pattern: sortedPattern(columns.pattern) }).some(
    ([column, value]) =>
      !isDeepStrictEqual(
        value,
        column === "pattern"
          ? sortedPattern(lecture.pattern)
          : lecture[column as keyof typeof columns],
      ),
  );
}

/** Saves the regular Speakers of a Lecture that has none yet, in order. */
async function saveSpeakers(tx: Tx, lectureId: string, speakerIds: string[]): Promise<void> {
  if (!speakerIds.length) return;
  await tx
    .insert(lectureSpeakers)
    .values(speakerIds.map((speakerId, position) => ({ lectureId, speakerId, position })));
}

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

type SpeakerInput = z.infer<typeof LectureProposalSchema>["speakers"];

/** A new Speaker whose honorific is neutral needs an explicit gender. */
export function requireSpeakerGender(list: SpeakerInput): void {
  for (const speaker of list) {
    if ("new" in speaker && !genderFromHonorific(speaker.new.honorific) && !speaker.new.gender) {
      throw new ORPCError("BAD_REQUEST", { message: `Pilih gender untuk ${speaker.new.name}` });
    }
  }
}

/** Maps each of `ids` to the Speaker it now stands for (merges); BAD_REQUEST if one is not found. */
async function speakerTargets(tx: Tx, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const exists = await tx
    .select({ id: speakers.id, mergedIntoId: speakers.mergedIntoId })
    .from(speakers)
    .where(and(inArray(speakers.id, ids), VISIBLE_OR_MERGED_SPEAKER))
    // Locked (in id order) so `withdrawUnusedSpeakers` cannot withdraw one meanwhile.
    .orderBy(asc(speakers.id))
    .for("share");
  const target = new Map(exists.map((speaker) => [speaker.id, speaker.mergedIntoId ?? speaker.id]));
  if (ids.some((id) => !target.has(id))) {
    throw new ORPCError("BAD_REQUEST", { message: "Pemateri tidak ditemukan" });
  }
  return target;
}

/** Ids of existing Speakers (following merges), in order; BAD_REQUEST if one is not found. */
export async function existingSpeakerIds(tx: Tx, list: { id: string }[]): Promise<string[]> {
  const ids = list.map((speaker) => speaker.id);
  const target = await speakerTargets(tx, ids);
  return [...new Set(ids.map((id) => target.get(id)!))];
}

/**
 * Speaker ids in order: existing ones are checked (following merges), new ones are created as
 * Proposed, or as Verified when an Admin enters them.
 */
export async function prepareSpeakers(
  tx: Tx,
  list: SpeakerInput,
  { proposer, now }: { proposer: User; now: Date },
): Promise<string[]> {
  const target = await speakerTargets(
    tx,
    list.flatMap((speaker) => ("id" in speaker ? [speaker.id] : [])),
  );

  const result: string[] = [];
  for (const speaker of list) {
    if ("id" in speaker) {
      result.push(target.get(speaker.id)!);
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

export const lectureRouter = { propose, checkDuplicates, updateProposed };
