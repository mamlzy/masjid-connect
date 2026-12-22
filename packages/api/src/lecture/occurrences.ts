import { lectures, lectureSpeakers, speakers, exceptions, places, type Db } from "@workspace/db";
import {
  computeOccurrences,
  occurrenceToJson,
  type RecordedException,
  type LocalDate,
  type SchedulePlace,
} from "@workspace/schedule";
import { and, asc, between, eq, inArray, sql, type SQL } from "drizzle-orm";

import {
  VISIBLE_LECTURE,
  VISIBLE_SPEAKER,
  VISIBLE_EXCEPTION,
  isPublicStatus,
  visibilityStatus,
} from "../visibility.ts";
import type { LectureWithOccurrences, SpeakerSummary } from "./schema.ts";

/**
 * For queries on the `places` table: the Place has an active Lecture, i.e. a visible Lecture
 * that is Recurring, or One-off with a date not yet past (today, local to the Place).
 * `verifiedOnly`: only Verified Lectures count.
 */
export function hasActiveLecture(
  now: Date,
  { verifiedOnly = false }: { verifiedOnly?: boolean } = {},
): SQL<boolean> {
  const placeToday = sql`(${now.toISOString()}::timestamptz AT TIME ZONE CASE ${places.timeZone}
    WHEN 'WIB' THEN 'Asia/Jakarta' WHEN 'WITA' THEN 'Asia/Makassar' ELSE 'Asia/Jayapura' END)::date`;
  return sql<boolean>`EXISTS (
    SELECT 1 FROM ${lectures}
    WHERE ${lectures.placeId} = ${places.id}
      AND ${VISIBLE_LECTURE}
      AND ${verifiedOnly ? sql`${lectures.status} = 'verified'` : sql`true`}
      AND (${lectures.kind} = 'recurring' OR (${lectures.pattern}->>'date')::date >= ${placeToday})
  )`;
}

/**
 * Fills in Lecture rows with Speakers and Occurrences within `range` (dates local to the
 * Place, inclusive). Lectures that are not visible (Rejected, Discontinued, Withdrawn) or have no
 * Occurrence in the range are not returned. Results are sorted by first Occurrence.
 */
export async function lectureWithOccurrences(
  db: Db,
  all: { lecture: typeof lectures.$inferSelect; place: SchedulePlace }[],
  range: { from: LocalDate; until: LocalDate },
): Promise<LectureWithOccurrences[]> {
  return occurrencesWithin(await loadLecture(db, all, range), range);
}

/**
 * Computes the Occurrences of loaded Lectures within `range`, which must lie inside the range
 * they were loaded with. Same filtering and order as `lectureWithOccurrences`.
 */
export function occurrencesWithin(
  loaded: LoadedLecture<SchedulePlace>[],
  range: { from: LocalDate; until: LocalDate },
): LectureWithOccurrences[] {
  return loaded
    .map(({ lecture: k, place: location, exceptions: p }) => ({
      ...k,
      occurrences: computeOccurrences({ lecture: k, exceptions: p, place: location, range }).map(
        occurrenceToJson,
      ),
    }))
    .filter((lecture) => lecture.occurrences.length > 0)
    .toSorted((a, b) => a.occurrences[0]!.start.localeCompare(b.occurrences[0]!.start));
}

export type LectureWithoutOccurrences = Omit<LectureWithOccurrences, "occurrences">;

export type LoadedLecture<T> = {
  lecture: LectureWithoutOccurrences;
  place: T;
  exceptions: OccurrenceException[];
};

/**
 * Visible Lectures (in input order) with their regular Speakers and visible Exceptions in
 * `range` (by creation time), without computing Occurrences. `place` is returned as-is.
 */
export async function loadLecture<T>(
  db: Db,
  all: { lecture: typeof lectures.$inferSelect; place: T }[],
  range: { from: LocalDate; until: LocalDate },
): Promise<LoadedLecture<T>[]> {
  const entries = all.flatMap(({ lecture: k, place: location }) =>
    isPublicStatus(k.status) ? [{ lecture: { ...k, status: k.status }, location }] : [],
  );
  if (!entries.length) return [];
  const ids = entries.map((d) => d.lecture.id);

  const relations = await db
    .select({ lectureId: lectureSpeakers.lectureId, speakers })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .where(and(inArray(lectureSpeakers.lectureId, ids), VISIBLE_SPEAKER))
    .orderBy(asc(lectureSpeakers.position));

  const speakersByLecture = new Map<string, SpeakerSummary[]>();
  for (const r of relations) {
    const list = speakersByLecture.get(r.lectureId) ?? [];
    list.push(summarizeSpeaker(r.speakers));
    speakersByLecture.set(r.lectureId, list);
  }

  // Rejected or Withdrawn Exceptions (or Proposed by an On Hold account) do not apply. Sorted by creation time: the last one wins (see computeOccurrences).
  const exceptionRow = await db
    .select()
    .from(exceptions)
    .where(
      and(
        inArray(exceptions.lectureId, ids),
        between(exceptions.occurrenceDate, range.from, range.until),
        VISIBLE_EXCEPTION,
      ),
    )
    .orderBy(asc(exceptions.createdAt), asc(exceptions.id));

  // Substitute Speakers not already loaded through the Lecture relation.
  const known = new Map(relations.map((r) => [r.speakers.id, summarizeSpeaker(r.speakers)]));
  const notYet = [
    ...new Set(exceptionRow.flatMap((exception) => exception.speakerIds ?? [])),
  ].filter((id) => !known.has(id));
  if (notYet.length) {
    for (const speaker of await db
      .select()
      .from(speakers)
      .where(and(inArray(speakers.id, notYet), VISIBLE_SPEAKER))) {
      known.set(speaker.id, summarizeSpeaker(speaker));
    }
  }

  const lectureExceptions = new Map<string, OccurrenceException[]>();
  for (const exception of exceptionRow) {
    const list = lectureExceptions.get(exception.lectureId) ?? [];
    list.push(toOccurrenceException(exception, known));
    lectureExceptions.set(exception.lectureId, list);
  }

  return entries.map(({ lecture: k, location }) => ({
    lecture: {
      id: k.id,
      kind: k.kind,
      title: k.title,
      topic: k.topic,
      audience: k.audience,
      livestreamUrl: k.livestreamUrl,
      notes: k.notes,
      status: k.status,
      pattern: k.pattern,
      timing: k.timing,
      speakers: speakersByLecture.get(k.id) ?? [],
    },
    place: location,
    exceptions: lectureExceptions.get(k.id) ?? [],
  }));
}

export function summarizeSpeaker(speaker: typeof speakers.$inferSelect): SpeakerSummary {
  // Rejected and Withdrawn Speakers are never loaded for the public (VISIBLE_SPEAKER).
  const status = visibilityStatus(speaker.status);
  return {
    id: speaker.id,
    name: speaker.name,
    honorific: speaker.honorific,
    gender: speaker.gender,
    status,
  };
}

export type OccurrenceException = RecordedException<SpeakerSummary>;

function toOccurrenceException(
  exception: typeof exceptions.$inferSelect,
  known: Map<string, SpeakerSummary>,
): OccurrenceException {
  const info = {
    id: exception.id,
    date: exception.occurrenceDate,
    status: visibilityStatus(exception.status),
  } as const;
  switch (exception.kind) {
    case "cancelled":
      return { ...info, kind: "cancelled" };
    case "speaker_changed":
      return {
        ...info,
        kind: "speaker_changed",
        speakers: (exception.speakerIds ?? []).flatMap((id) => known.get(id) ?? []),
      };
    case "time_changed":
      return { ...info, kind: "time_changed", time: exception.time! };
  }
}
