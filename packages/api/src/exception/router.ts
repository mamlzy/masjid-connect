import { ORPCError } from "@orpc/server";
import { lectures, exceptions, places, type Db, type Tx } from "@workspace/db";
import { genderFromHonorific } from "@workspace/db/honorifics";
import { EXCEPTION_DAY_LIMIT, occurrenceEditable } from "@workspace/schedule";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { REJECTED_SOURCES } from "../confirmation/target.ts";
import { NewSpeakerSchema, prepareSpeakers } from "../lecture/router.ts";
import { isAdmin, type User } from "../context.ts";
import { requireLogin } from "../procedures.ts";
import { verifyAdminEntry } from "../proposal/admin-entry.ts";
import { useProposalQuota } from "../proposal/quota.ts";
import { VISIBLE_LECTURE_AND_PLACE, VISIBLE_EXCEPTION, latLng } from "../visibility.ts";
import { announceException } from "./announce.ts";

const Base = {
  lectureId: z.uuid(),
  /** Occurrence date, local to the Place. */
  date: z.iso.date({ error: "Tanggal tidak valid" }),
};

export const ExceptionFieldsSchema = z.discriminatedUnion("kind", [
  z.object({ ...Base, kind: z.literal("cancelled") }),
  z.object({
    ...Base,
    kind: z.literal("speaker_changed"),
    /** Substitute Speakers: existing (`id`) or a new Proposed Speaker (`new`), in order. */
    speakers: z
      .array(z.union([z.object({ id: z.uuid() }), z.object({ new: NewSpeakerSchema })]))
      .min(1, "Pilih minimal satu Pemateri pengganti")
      .max(10, "Maksimal 10 Pemateri"),
  }),
  z.object({
    ...Base,
    kind: z.literal("time_changed"),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Jam tidak valid"),
  }),
]);
export type ExceptionFields = z.infer<typeof ExceptionFieldsSchema>;

const OCCURRENCE_MESSAGE = {
  already_past: "Sesi ini sudah lewat",
  too_far: `Perubahan hanya bisa dicatat untuk Sesi dalam ${EXCEPTION_DAY_LIMIT} hari ke depan`,
  no_occurrence: "Tidak ada Sesi pada tanggal ini",
} as const;

const UNTRUSTED_MESSAGE = "Perubahan bisa dicatat setelah minimal satu Usulanmu Terverifikasi";

/**
 * Records an Exception for one Occurrence (cancelled, Speaker changed, time changed). Only for
 * Admins and Users with ≥1 Verified Proposal, and for Occurrences that have not started, within the next
 * 30 days. The Exception shows right away as "info jamaah" (Proposed status), then is confirmed
 * like other Proposals and enters the Admin queue; an Admin's own is Verified right away. Uses
 * the daily Proposal quota.
 */
const record = requireLogin
  .input(ExceptionFieldsSchema)
  .output(
    z.discriminatedUnion("result", [
      z.object({ result: z.literal("recorded"), exception: z.object({ id: z.uuid() }) }),
      /** The same Exception is already recorded; nothing is saved. Offer a Confirmation. */
      z.object({ result: z.literal("already_exists"), exception: z.object({ id: z.uuid() }) }),
    ]),
  )
  .handler(async ({ input, context }) => {
    const now = context.clock.now();
    const proposerId = context.user.id;

    if (!(await mayRecordExceptions(context.db, context.user))) {
      throw new ORPCError("FORBIDDEN", { message: UNTRUSTED_MESSAGE });
    }
    if (input.kind === "speaker_changed") {
      for (const speaker of input.speakers) {
        if (
          "new" in speaker &&
          !genderFromHonorific(speaker.new.honorific) &&
          !speaker.new.gender
        ) {
          throw new ORPCError("BAD_REQUEST", { message: `Pilih gender untuk ${speaker.new.name}` });
        }
      }
    }

    return context.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ lecture: lectures, location: places.location, timeZone: places.timeZone })
        .from(lectures)
        .innerJoin(places, eq(lectures.placeId, places.id))
        .where(and(eq(lectures.id, input.lectureId), VISIBLE_LECTURE_AND_PLACE));
      if (!row) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });

      const check = occurrenceEditable({
        lecture: { pattern: row.lecture.pattern, timing: row.lecture.timing, speakers: [] },
        place: { ...latLng(row.location), timeZone: row.timeZone },
        date: input.date,
        now,
      });
      if (check.result !== "allowed") {
        throw new ORPCError("BAD_REQUEST", { message: OCCURRENCE_MESSAGE[check.result] });
      }
      if (
        input.kind === "time_changed" &&
        !check.occurrence.estimate &&
        check.occurrence.startTime === input.time
      ) {
        throw new ORPCError("BAD_REQUEST", { message: "Jam baru sama dengan jadwal biasanya" });
      }

      const same = await findSameException(tx, input);
      if (same) return { result: "already_exists" as const, exception: { id: same } };

      const newSpeaker =
        input.kind === "speaker_changed"
          ? input.speakers.filter((speaker) => "new" in speaker).length
          : 0;
      await useProposalQuota(tx, context.user, now, 1 + newSpeaker);

      const [next] = await tx
        .insert(exceptions)
        .values({
          lectureId: input.lectureId,
          occurrenceDate: input.date,
          kind: input.kind,
          speakerIds:
            input.kind === "speaker_changed"
              ? await prepareSpeakers(tx, input.speakers, { proposer: context.user, now })
              : null,
          time: input.kind === "time_changed" ? input.time : null,
          status: "proposed",
          proposerId,
          createdAt: now,
        })
        .returning({ id: exceptions.id });
      // Verifying announces it too, so followers only get the "verified" text.
      if (!(await verifyAdminEntry(tx, context.user, "exception", next!.id))) {
        await announceException(tx, { kind: "recorded", exceptionId: next!.id });
      }
      return { result: "recorded" as const, exception: { id: next!.id } };
    });
  });

/** For the form: whether this User may record Exceptions yet. */
const mayRecord = requireLogin
  .output(z.object({ allowed: z.boolean(), reason: z.string().nullable() }))
  .handler(async ({ context }) => {
    const allowed = await mayRecordExceptions(context.db, context.user);
    return { allowed, reason: allowed ? null : UNTRUSTED_MESSAGE };
  });

/**
 * An Admin always may; a User needs ≥1 Verified Proposal of any kind (Lecture, Place,
 * Exception, Speaker).
 */
async function mayRecordExceptions(db: Db, user: User): Promise<boolean> {
  if (isAdmin(user)) return true;
  for (const source of REJECTED_SOURCES) {
    const [exists] = await db
      .select({ id: source.id })
      .from(source)
      .where(and(eq(source.proposerId, user.id), eq(source.status, "verified")))
      .limit(1);
    if (exists) return true;
  }
  return false;
}

/**
 * A visible Exception with exactly the same content (Occurrence, kind, Speakers/time). A Speaker
 * change to a new Speaker is never considered the same.
 */
async function findSameException(tx: Tx, input: ExceptionFields): Promise<string | null> {
  const exists = await tx
    .select({ id: exceptions.id, speakers: exceptions.speakerIds, time: exceptions.time })
    .from(exceptions)
    .where(
      and(
        eq(exceptions.lectureId, input.lectureId),
        eq(exceptions.occurrenceDate, input.date),
        eq(exceptions.kind, input.kind),
        VISIBLE_EXCEPTION,
      ),
    );
  const matches = exists.find((exception) => {
    switch (input.kind) {
      case "cancelled":
        return true;
      case "time_changed":
        return exception.time === input.time;
      case "speaker_changed": {
        const ids = input.speakers.map((x) => ("id" in x ? x.id : null));
        return ids.every(Boolean) && ids.join() === (exception.speakers ?? []).join();
      }
    }
  });
  return matches?.id ?? null;
}

export const exceptionRouter = { record, mayRecord };
