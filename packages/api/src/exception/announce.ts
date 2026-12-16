import { lectures, lectureSpeakers, speakers, exceptions, places, type Tx } from "@workspace/db";
import { EXCEPTION_KIND_LABEL } from "@workspace/db/label";
import { computeOccurrences, localTimeToInstant } from "@workspace/schedule";
import { and, eq, inArray } from "drizzle-orm";

import { followersOf } from "../notifications/followers.ts";
import { enqueue } from "../notifications/queue.ts";
import { formatLongDate, speakerName } from "../share/text.ts";
import {
  VISIBLE_LECTURE_AND_PLACE,
  VISIBLE_SPEAKER,
  VISIBLE_EXCEPTION,
  latLng,
} from "../visibility.ts";

/**
 * Exception events to announce to followers of its Lecture/Speakers/Place.
 * - `recorded`: a User just recorded the Exception (shown right away as "info jamaah").
 * - `verified`: the Exception became Verified (through Confirmation or an Admin).
 */
export type ExceptionEvent = { kind: "recorded" | "verified"; exceptionId: string };

/**
 * Queues Exception notifications for followers of the Place, the Lecture's regular Speakers, and
 * the substitute Speakers, but not for whoever recorded it. Called inside the transaction that
 * saves the Exception; the scheduler sends them after commit. Each Exception is announced only
 * once, so when it becomes Verified only those not yet notified get it.
 */
export async function announceException(tx: Tx, event: ExceptionEvent): Promise<void> {
  const [line] = await tx
    .select({
      exception: exceptions,
      lecture: { title: lectures.title, pattern: lectures.pattern, timing: lectures.timing },
      place: { id: places.id, name: places.name, location: places.location, zone: places.timeZone },
    })
    .from(exceptions)
    .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(and(eq(exceptions.id, event.exceptionId), VISIBLE_EXCEPTION, VISIBLE_LECTURE_AND_PLACE));
  if (!line) return;
  const { exception: p, lecture: k, place: t } = line;

  const [occurrence] = computeOccurrences({
    lecture: { pattern: k.pattern, timing: k.timing, speakers: [] },
    place: { ...latLng(t.location), timeZone: t.zone },
    range: { from: p.occurrenceDate, until: p.occurrenceDate },
  });
  if (!occurrence) return;
  const originalTime = `${occurrence.estimate ? "~" : ""}${occurrence.startTime} ${t.zone}`;

  const unchanged = (
    await tx
      .select({ id: lectureSpeakers.speakerId })
      .from(lectureSpeakers)
      .where(eq(lectureSpeakers.lectureId, p.lectureId))
  ).map((r) => r.id);
  const replacement = p.speakerIds?.length
    ? await tx
        .select()
        .from(speakers)
        .where(and(inArray(speakers.id, p.speakerIds), VISIBLE_SPEAKER))
    : [];

  const start = `Sesi ${formatLongDate(p.occurrenceDate)}`;
  let content: string;
  let expiresAt = occurrence.start;
  switch (p.kind) {
    case "cancelled":
      content = `${start} (${originalTime}) di ${t.name} libur.`;
      break;
    case "speaker_changed": {
      const name = (p.speakerIds ?? []).flatMap((id) => {
        const x = replacement.find((q) => q.id === id);
        return x ? [speakerName(x)] : [];
      });
      content = `${start} (${originalTime}) di ${t.name} diisi ${name.join(", ")}.`;
      break;
    }
    case "time_changed": {
      content = `${start} di ${t.name} pindah ke ${p.time} ${t.zone} (semula ${originalTime}).`;
      const newStart = localTimeToInstant(p.occurrenceDate, p.time!, t.zone);
      if (newStart > expiresAt) expiresAt = newStart;
      break;
    }
  }
  if (p.status === "proposed") content += " Info jamaah, belum terverifikasi.";

  const recipients = await followersOf(tx, {
    places: [t.id],
    speakers: [...unchanged, ...replacement.map((q) => q.id)],
  });
  await enqueue(
    tx,
    recipients
      .filter((id) => id !== p.proposerId)
      .map((userId) => ({
        userId,
        kind: "exception" as const,
        key: `exception:${p.id}`,
        title: `${EXCEPTION_KIND_LABEL[p.kind]}: ${k.title}`,
        content,
        url: `/kajian/${p.lectureId}`,
        expiresAt,
      })),
  );
}
