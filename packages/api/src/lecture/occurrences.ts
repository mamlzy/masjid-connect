import { lectures, lectureSpeakers, speakers, exceptions, places, type Db } from "@workspace/db";
import {
  computeOccurrences,
  occurrenceToJson,
  type RecordedException,
  type DateOption,
  type SchedulePlace,
} from "@workspace/schedule";
import { and, asc, between, eq, inArray, sql, type SQL } from "drizzle-orm";

import {
  VISIBLE_LECTURE,
  VISIBLE_SPEAKER,
  VISIBLE_EXCEPTION,
  visibilityStatus,
} from "../visibility.ts";
import type { LectureWithOccurrences, SpeakerSummary } from "./schema.ts";

/**
 * Untuk query atas tabel `tempat`: Tempat itu punya Kajian aktif, yaitu Kajian tampil
 * yang Rutin, atau Sekali yang tanggalnya belum lewat (hari ini lokal Tempat).
 * `hanyaTerverifikasi`: hanya Kajian Terverifikasi yang dihitung.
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
 * Melengkapi baris Kajian dengan Pemateri dan Sesi dalam `rentang` (tanggal lokal
 * Tempat, inklusif). Kajian yang tidak tampil (Ditolak, Berhenti) atau tanpa Sesi di
 * rentang itu tidak dikembalikan. Hasil urut menurut Sesi pertama.
 */
export async function lectureWithOccurrences(
  db: Db,
  all: { lecture: typeof lectures.$inferSelect; place: SchedulePlace }[],
  range: { from: DateOption; until: DateOption },
): Promise<LectureWithOccurrences[]> {
  return (await loadLecture(db, all, range))
    .map(({ lecture: k, place: location, exceptions: p }) => ({
      ...k,
      occurrences: computeOccurrences({ lecture: k, exceptions: p, place: location, range }).map(
        occurrenceToJson,
      ),
    }))
    .filter((k) => k.occurrences.length > 0)
    .toSorted((a, b) => a.occurrences[0]!.start.localeCompare(b.occurrences[0]!.start));
}

export type LectureWithoutOccurrences = Omit<LectureWithOccurrences, "occurrences">;

/**
 * Kajian yang tampil (urutan masukan) dengan Pemateri tetapnya dan Perubahan non-Ditolak
 * di `rentang` (urut waktu dibuat), tanpa menghitung Sesi. `tempat` dikembalikan apa adanya.
 */
export async function loadLecture<T>(
  db: Db,
  all: { lecture: typeof lectures.$inferSelect; place: T }[],
  range: { from: DateOption; until: DateOption },
): Promise<{ lecture: LectureWithoutOccurrences; place: T; exceptions: OccurrenceException[] }[]> {
  const entries = all.flatMap(({ lecture: k, place: location }) =>
    k.status === "proposed" || k.status === "verified"
      ? [{ lecture: { ...k, status: k.status }, location }]
      : [],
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

  // Perubahan Ditolak (atau Usulan akun Ditahan) tidak berlaku. Urut waktu dibuat: yang terakhir menang (lihat hitungSesi).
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

  // Pemateri pengganti yang belum termuat lewat relasi Kajian.
  const known = new Map(relations.map((r) => [r.speakers.id, summarizeSpeaker(r.speakers)]));
  const notYet = [...new Set(exceptionRow.flatMap((p) => p.speakerIds ?? []))].filter(
    (id) => !known.has(id),
  );
  if (notYet.length) {
    for (const p of await db
      .select()
      .from(speakers)
      .where(and(inArray(speakers.id, notYet), VISIBLE_SPEAKER))) {
      known.set(p.id, summarizeSpeaker(p));
    }
  }

  const lectureExceptions = new Map<string, OccurrenceException[]>();
  for (const p of exceptionRow) {
    const list = lectureExceptions.get(p.lectureId) ?? [];
    list.push(toOccurrenceException(p, known));
    lectureExceptions.set(p.lectureId, list);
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

export function summarizeSpeaker(p: typeof speakers.$inferSelect): SpeakerSummary {
  // Pemateri Ditolak tidak pernah dimuat untuk publik (PEMATERI_TAMPIL).
  const status = visibilityStatus(p.status);
  return { id: p.id, name: p.name, honorific: p.honorific, gender: p.gender, status };
}

export type OccurrenceException = RecordedException<SpeakerSummary>;

function toOccurrenceException(
  p: typeof exceptions.$inferSelect,
  known: Map<string, SpeakerSummary>,
): OccurrenceException {
  const info = {
    id: p.id,
    date: p.occurrenceDate,
    status: visibilityStatus(p.status),
  } as const;
  switch (p.kind) {
    case "cancelled":
      return { ...info, kind: "cancelled" };
    case "speaker_changed":
      return {
        ...info,
        kind: "speaker_changed",
        speakers: (p.speakerIds ?? []).flatMap((id) => known.get(id) ?? []),
      };
    case "time_changed":
      return { ...info, kind: "time_changed", time: p.time! };
  }
}
