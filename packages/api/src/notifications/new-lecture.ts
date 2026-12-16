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
 * Antrekan "Kajian baru" untuk pengikut Pemateri tetap Kajian ini (bukan pengikut
 * Tempat), kecuali pengusulnya. Dipanggil saat Kajian menjadi Terverifikasi (lewat
 * Konfirmasi atau Admin), di dalam transaksi `ubahStatus`; Usulan belum dikabarkan.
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

  // Per pengikut: Pemateri pertama (urutan Kajian) yang dia ikuti.
  const rows = await tx
    .select({ userId: speakerFollows.userId, speakers })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .innerJoin(speakerFollows, eq(speakerFollows.speakerId, speakers.id))
    .where(and(eq(lectureSpeakers.lectureId, lectureId), VISIBLE_SPEAKER))
    .orderBy(asc(lectureSpeakers.position));
  const followed = new Map<string, string>();
  for (const b of rows) {
    if (b.userId === k.proposerId || followed.has(b.userId)) continue;
    followed.set(b.userId, speakerName(b.speakers));
  }

  const content = `${k.title} · ${scheduleText(k.pattern, k.timing, k.zone)} · ${k.place}`;
  await enqueue(
    tx,
    [...followed].map(([userId, name]) => ({
      userId,
      kind: "new_lecture" as const,
      key: `kajian_baru:${lectureId}`,
      title: `Kajian baru: ${name}`,
      content,
      url: `/kajian/${lectureId}`,
    })),
  );
}
