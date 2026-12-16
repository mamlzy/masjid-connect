import {
  speakerFollows,
  lectures,
  lectureSpeakers,
  speakers,
  places,
  type Tx,
} from "@workspace/db";
import { and, asc, eq } from "drizzle-orm";

import { speakerName, scheduleText } from "../share/text.ts";
import { VISIBLE_LECTURE_AND_PLACE, VISIBLE_SPEAKER } from "../visibility.ts";
import { enqueue } from "./queue.ts";

/**
 * Queues the "new Lecture" notification for followers of this Lecture's regular Speakers
 * (not followers of the Place), except its proposer. Called when the Lecture becomes
 * Verified (through Confirmation or an Admin), inside the `setStatus` transaction;
 * Proposed Lectures are not announced yet.
 */
export async function announceNewLecture(tx: Tx, lectureId: string): Promise<void> {
  const [k] = await tx
    .select({
      title: lectures.title,
      pattern: lectures.pattern,
      timing: lectures.timing,
      proposerId: lectures.proposerId,
      place: places.name,
      zone: places.timeZone,
    })
    .from(lectures)
    .innerJoin(places, eq(lectures.placeId, places.id))
    .where(and(eq(lectures.id, lectureId), VISIBLE_LECTURE_AND_PLACE));
  if (!k) return;

  // Per follower: the first Speaker (in the Lecture's order) they follow.
  const rows = await tx
    .select({ userId: speakerFollows.userId, speakers })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .innerJoin(speakerFollows, eq(speakerFollows.speakerId, speakers.id))
    .where(and(eq(lectureSpeakers.lectureId, lectureId), VISIBLE_SPEAKER))
    .orderBy(asc(lectureSpeakers.position));
  const followed = new Map<string, string>();
  for (const row of rows) {
    if (row.userId === k.proposerId || followed.has(row.userId)) continue;
    followed.set(row.userId, speakerName(row.speakers));
  }

  const content = `${k.title} · ${scheduleText(k.pattern, k.timing, k.zone)} · ${k.place}`;
  await enqueue(
    tx,
    [...followed].map(([userId, name]) => ({
      userId,
      kind: "new_lecture" as const,
      key: `new_lecture:${lectureId}`,
      title: `Kajian baru: ${name}`,
      content,
      url: `/kajian/${lectureId}`,
    })),
  );
}
