import type { Db } from "./client.ts";
import {
  SAMPLE_FACILITIES,
  SAMPLE_ARCHIVE_PHOTOS,
  SAMPLE_LECTURES,
  SAMPLE_SPEAKERS,
  SAMPLE_PLACE,
  SAMPLE_MAP_PLACES,
} from "./samples.ts";
import {
  archivePhotos,
  archivePhotoSyncs,
  exceptions,
  lectures,
  lectureSpeakers,
  places,
  speakers,
} from "./schema/index.ts";

/** Idempotent: seeds sample data for local development. */
export async function seedSample(db: Db, now = new Date()) {
  await db
    .insert(places)
    .values([{ ...SAMPLE_PLACE, facilities: [...SAMPLE_FACILITIES] }, ...SAMPLE_MAP_PLACES])
    .onConflictDoNothing();
  await db
    .insert(archivePhotos)
    .values(
      SAMPLE_ARCHIVE_PHOTOS.map((f, position) => ({ ...f, placeId: SAMPLE_PLACE.id, position })),
    )
    .onConflictDoNothing();
  await db
    .insert(archivePhotoSyncs)
    .values({
      placeId: SAMPLE_PLACE.id,
      commonsRef: SAMPLE_PLACE.commonsRef,
      syncedAt: now,
    })
    .onConflictDoNothing();
  await db
    .insert(speakers)
    .values(
      SAMPLE_SPEAKERS.map((speaker) => ({
        ...speaker,
        aliases: "aliases" in speaker ? [...speaker.aliases] : [],
        links: "links" in speaker ? [...speaker.links] : [],
      })),
    )
    .onConflictDoNothing();
  await db
    .insert(lectures)
    .values(
      SAMPLE_LECTURES.map((lecture) => ({
        id: lecture.id,
        placeId: lecture.placeId,
        kind: lecture.kind,
        pattern: lecture.pattern,
        timing: lecture.timing,
        title: lecture.title,
        topic: lecture.topic,
        audience: lecture.audience,
        livestreamUrl: lecture.livestreamUrl,
        notes: lecture.notes,
        status: lecture.status,
      })),
    )
    .onConflictDoNothing();
  await db
    .insert(lectureSpeakers)
    .values(
      SAMPLE_LECTURES.flatMap((lecture) =>
        lecture.speakerIds.map((speakerId, position) => ({
          lectureId: lecture.id,
          speakerId,
          position,
        })),
      ),
    )
    .onConflictDoNothing();

  // Sample Exceptions are moved to the current week on every seed run, so a cancellation
  // and a Speaker change are always visible on Place Detail.
  const week = thisWeekWib(now);
  const [tafsir, womenOnly] = SAMPLE_LECTURES as [
    (typeof SAMPLE_LECTURES)[number],
    (typeof SAMPLE_LECTURES)[number],
  ];
  const sample = [
    {
      id: "9e4f0a2b-3c5d-4e6f-8a7b-000000000001",
      lectureId: tafsir.id,
      occurrenceDate: week.wednesday,
      kind: "speaker_changed" as const,
      speakerIds: [SAMPLE_SPEAKERS[3].id],
      time: null,
      status: "proposed" as const,
    },
    {
      id: "9e4f0a2b-3c5d-4e6f-8a7b-000000000002",
      lectureId: womenOnly.id,
      occurrenceDate: week.thursday,
      kind: "cancelled" as const,
      speakerIds: null,
      time: null,
      status: "verified" as const,
    },
  ];
  for (const exception of sample) {
    await db
      .insert(exceptions)
      .values(exception)
      .onConflictDoUpdate({
        target: exceptions.id,
        set: { occurrenceDate: exception.occurrenceDate },
      });
  }
}

/** This week's (Monday-Sunday) Wednesday and Thursday dates in WIB. */
function thisWeekWib(now: Date) {
  const wib = new Date(now.getTime() + 7 * 3_600_000);
  const monday = new Date(wib.getTime() - ((wib.getUTCDay() + 6) % 7) * 86_400_000);
  const date = (n: number) =>
    new Date(monday.getTime() + n * 86_400_000).toISOString().slice(0, 10);
  return { wednesday: date(2), thursday: date(3) };
}
