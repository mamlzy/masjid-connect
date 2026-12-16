import { lectures, lectureSpeakers, speakers, type Db } from "@workspace/db";
import {
  dayOf,
  prayerSchedule,
  AFTER_PRAYER_MINUTES,
  localDate,
  type Day,
  type Pattern,
  type SchedulePlace,
  type LectureTiming,
} from "@workspace/schedule";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { VISIBLE_LECTURE, VISIBLE_SPEAKER, visibilityStatus } from "../visibility.ts";
import { summarizeSpeaker } from "./occurrences.ts";
import {
  SpeakerSummarySchema,
  PatternSchema,
  LectureTimingSchema,
  VisibilityStatusSchema,
} from "./schema.ts";

/** Selisih jam terbesar agar dua Kajian dianggap sama. */
export const DUPLICATE_MINUTES = 30;

/** Kajian yang mirip dengan isian Pengguna, untuk ditawari Konfirmasi. */
export const SimilarLectureSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["recurring", "one_off"]),
  title: z.string(),
  status: VisibilityStatusSchema,
  pattern: PatternSchema,
  timing: LectureTimingSchema,
  speakers: z.array(SpeakerSummarySchema),
});
export type SimilarLectures = z.infer<typeof SimilarLectureSchema>;

/**
 * Kajian tampil (bukan Usulan akun Ditahan) di Tempat yang sama yang hari polanya beririsan dan waktunya berdekatan
 * (jam berselisih ≤ 30 menit, atau "ba'da" sholat yang sama). Jam pasti dibandingkan
 * dengan perkiraan "ba'da" di lokasi Tempat.
 */
export async function findSimilarLectures(
  db: Pick<Db, "select">,
  fields: { placeId: string; pattern: Pattern; timing: LectureTiming },
  place: SchedulePlace,
  now: Date,
): Promise<SimilarLectures[]> {
  const candidates = await db
    .select()
    .from(lectures)
    .where(and(eq(lectures.placeId, fields.placeId), VISIBLE_LECTURE))
    .orderBy(asc(lectures.createdAt), asc(lectures.id));

  const today = localDate(now, place.timeZone);
  const similar = candidates.filter((k) => {
    if (!patternsOverlap(k.pattern, fields.pattern)) return false;
    const reference = [k.pattern, fields.pattern].find((p) => p.kind === "one_off")?.date ?? today;
    const afterPrayerMinutes = (prayer: keyof ReturnType<typeof prayerSchedule>) =>
      toMinutes(prayerSchedule(place, reference)[prayer].time) + AFTER_PRAYER_MINUTES;
    return timesClose(k.timing, fields.timing, afterPrayerMinutes);
  });
  if (!similar.length) return [];

  const relations = await db
    .select({ lectureId: lectureSpeakers.lectureId, speakers })
    .from(lectureSpeakers)
    .innerJoin(speakers, eq(lectureSpeakers.speakerId, speakers.id))
    .where(
      and(
        inArray(
          lectureSpeakers.lectureId,
          similar.map((k) => k.id),
        ),
        VISIBLE_SPEAKER,
      ),
    )
    .orderBy(asc(lectureSpeakers.position));

  return similar.map((k) => ({
    id: k.id,
    kind: k.kind,
    title: k.title,
    status: visibilityStatus(k.status),
    pattern: k.pattern,
    timing: k.timing,
    speakers: relations
      .filter((r) => r.lectureId === k.id)
      .map((r) => summarizeSpeaker(r.speakers)),
  }));
}

const ALL_WEEKS = [1, 2, 3, 4, 5];

/** Pekan ke-N kemunculan hari itu dalam bulannya (tanggal 1-7 = ke-1, ...). */
const weeksOfMonth = (date: string) => Math.ceil(Number(date.slice(8, 10)) / 7);

/** Hari pola dan pekan ke-N tempat Sesi bisa jatuh. */
function slot(pattern: Exclude<Pattern, { kind: "one_off" }>): Map<Day, number[]> {
  return pattern.kind === "weekly"
    ? new Map(pattern.days.map((h) => [h, ALL_WEEKS]))
    : new Map([[pattern.day, pattern.weeksOfMonth]]);
}

/** Apakah dua pola bisa menghasilkan Sesi pada tanggal yang sama. */
export function patternsOverlap(a: Pattern, b: Pattern): boolean {
  if (a.kind === "one_off" && b.kind === "one_off") return a.date === b.date;
  if (a.kind === "one_off" || b.kind === "one_off") {
    const [oneOff, recurring] = a.kind === "one_off" ? [a, b] : [b, a];
    if (oneOff.kind !== "one_off" || recurring.kind === "one_off") return false;
    return slot(recurring).get(dayOf(oneOff.date))?.includes(weeksOfMonth(oneOff.date)) ?? false;
  }
  const sb = slot(b);
  return [...slot(a)].some(([day, week]) => week.some((n) => sb.get(day)?.includes(n)));
}

function timesClose(
  a: LectureTiming,
  b: LectureTiming,
  afterPrayerMinutes: (
    prayer: Extract<LectureTiming, { kind: "after_prayer" }>["prayer"],
  ) => number,
): boolean {
  if (a.kind === "after_prayer" && b.kind === "after_prayer") return a.prayer === b.prayer;
  const minutes = (w: LectureTiming) =>
    w.kind === "fixed" ? toMinutes(w.time) : afterPrayerMinutes(w.prayer);
  return Math.abs(minutes(a) - minutes(b)) <= DUPLICATE_MINUTES;
}

function toMinutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}
