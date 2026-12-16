import type { Day, PrayerName } from "@workspace/schedule";
import { z } from "zod";

export const DateSchema = z.iso.date();
export const TimeZoneSchema = z.enum(["WIB", "WITA", "WIT"]);
/** Status data yang tampil ke publik (Ditolak dan Berhenti tidak pernah tampil). */
export const VisibilityStatusSchema = z.enum(["proposed", "verified"]);
export const TimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const DaySchema = z.enum([
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const satisfies readonly Day[]);
export const PrayerNameSchema = z.enum([
  "fajr",
  "dhuhr",
  "asr",
  "maghrib",
  "isha",
] as const satisfies readonly PrayerName[]);

/** Bentuk `Pola` dari @workspace/jadwal. */
export const PatternSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("weekly"), days: z.array(DaySchema) }),
  z.object({
    kind: z.literal("monthly"),
    day: DaySchema,
    weeksOfMonth: z.array(z.number().int()),
  }),
  z.object({ kind: z.literal("one_off"), date: DateSchema }),
]);

/** Bentuk `WaktuKajian` dari @workspace/jadwal. */
export const LectureTimingSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fixed"), time: TimeSchema }),
  z.object({ kind: z.literal("after_prayer"), prayer: PrayerNameSchema }),
]);

/** Pemateri secukupnya untuk kartu Sesi dan daftar avatar. */
export const SpeakerSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  honorific: z.string().nullable(),
  gender: z.enum(["male", "female"]),
  status: VisibilityStatusSchema,
});
export type SpeakerSummary = z.infer<typeof SpeakerSummarySchema>;

export const OccurrenceSchema = z.object({
  date: DateSchema,
  day: DaySchema,
  /** Jam mulai lokal Tempat. */
  startTime: TimeSchema,
  /** Waktu mulai absolut, ISO. */
  start: z.iso.datetime(),
  /** Jam diperkirakan dari waktu sholat ("~"). */
  estimate: z.boolean(),
  cancelled: z.boolean(),
  changed: z.boolean(),
  /** Pemateri efektif Sesi ini. */
  speakers: z.array(SpeakerSummarySchema),
  /** Pemateri menurut pola, hanya bila Sesi ini ganti Pemateri. */
  originalSpeakers: z.array(SpeakerSummarySchema).nullable(),
  /** Perubahan yang berlaku (Ditolak tidak ikut). Usulan tampil sebagai "info jamaah". */
  exceptions: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(["cancelled", "speaker_changed", "time_changed"]),
      status: VisibilityStatusSchema,
    }),
  ),
});
export type OccurrenceOutput = z.infer<typeof OccurrenceSchema>;

export const LectureWithOccurrencesSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["recurring", "one_off"]),
  title: z.string(),
  topic: z.string().nullable(),
  audience: z.enum(["general", "women", "men"]),
  livestreamUrl: z.string().nullable(),
  notes: z.string().nullable(),
  status: VisibilityStatusSchema,
  pattern: PatternSchema,
  timing: LectureTimingSchema,
  /** Pemateri tetap menurut pola. */
  speakers: z.array(SpeakerSummarySchema),
  occurrences: z.array(OccurrenceSchema),
});
export type LectureWithOccurrences = z.infer<typeof LectureWithOccurrencesSchema>;
