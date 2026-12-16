import { ORPCError } from "@orpc/server";
import { lectures, attendances, places } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { lectureWithOccurrences } from "../lecture/occurrences.ts";
import { DateSchema } from "../lecture/schema.ts";
import { requireLogin } from "../procedures.ts";
import { VISIBLE_LECTURE_AND_PLACE } from "../visibility.ts";

const OccurrenceInputSchema = z.object({
  lectureId: z.uuid(),
  /** Occurrence date, local to the Place. */
  date: DateSchema,
});

const AttendanceStatusSchema = z.object({ attended: z.boolean() });

/**
 * Records Attendance at one Occurrence. Only for Occurrences in progress or already held
 * according to the context clock, and not for cancelled Occurrences. Recording twice is fine.
 */
const record = requireLogin
  .input(OccurrenceInputSchema)
  .output(AttendanceStatusSchema)
  .handler(async ({ input, context }) => {
    const [line] = await context.db
      .select({ lecture: lectures, place: places })
      .from(lectures)
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(and(eq(lectures.id, input.lectureId), VISIBLE_LECTURE_AND_PLACE));
    if (!line) throw new ORPCError("NOT_FOUND", { message: "Kajian tidak ditemukan" });

    const [full] = await lectureWithOccurrences(
      context.db,
      [
        {
          lecture: line.lecture,
          place: {
            lng: line.place.location.x,
            lat: line.place.location.y,
            timeZone: line.place.timeZone,
          },
        },
      ],
      { from: input.date, until: input.date },
    );
    const occurrence = full?.occurrences[0];
    if (!occurrence)
      throw new ORPCError("BAD_REQUEST", { message: "Tidak ada Sesi pada tanggal itu" });
    if (occurrence.cancelled) throw new ORPCError("BAD_REQUEST", { message: "Sesi ini libur" });

    const now = context.clock.now();
    if (new Date(occurrence.start) > now) {
      throw new ORPCError("BAD_REQUEST", { message: "Sesi belum dimulai" });
    }

    await context.db
      .insert(attendances)
      .values({
        userId: context.user.id,
        lectureId: input.lectureId,
        occurrenceDate: input.date,
        createdAt: now,
      })
      .onConflictDoNothing();
    return { attended: true };
  });

/** Cancels the User's own Attendance. No error if none was recorded. */
const cancel = requireLogin
  .input(OccurrenceInputSchema)
  .output(AttendanceStatusSchema)
  .handler(async ({ input, context }) => {
    await context.db
      .delete(attendances)
      .where(
        and(
          eq(attendances.userId, context.user.id),
          eq(attendances.lectureId, input.lectureId),
          eq(attendances.occurrenceDate, input.date),
        ),
      );
    return { attended: false };
  });

/** Attendance history of the logged-in User, most recent Occurrence first. Private. */
const history = requireLogin
  .output(
    z.array(
      z.object({
        date: DateSchema,
        lecture: z.object({ id: z.uuid(), title: z.string() }),
        place: z.object({ id: z.uuid(), name: z.string() }),
        recordedAt: z.iso.datetime(),
      }),
    ),
  )
  .handler(async ({ context }) => {
    const rows = await context.db
      .select({
        date: attendances.occurrenceDate,
        recordedAt: attendances.createdAt,
        lectureId: lectures.id,
        title: lectures.title,
        placeId: places.id,
        name: places.name,
      })
      .from(attendances)
      .innerJoin(lectures, eq(attendances.lectureId, lectures.id))
      .innerJoin(places, eq(lectures.placeId, places.id))
      .where(eq(attendances.userId, context.user.id))
      .orderBy(desc(attendances.occurrenceDate), desc(attendances.createdAt));
    return rows.map((row) => ({
      date: row.date,
      lecture: { id: row.lectureId, title: row.title },
      place: { id: row.placeId, name: row.name },
      recordedAt: row.recordedAt.toISOString(),
    }));
  });

export const attendanceRouter = { record, cancel, history };
