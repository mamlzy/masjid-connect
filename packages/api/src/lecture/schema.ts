import type { Day, PrayerName } from "@workspace/schedule";
import { z } from "zod";

export const DateSchema = z.iso.date();
export const TimeZoneSchema = z.enum(["WIB", "WITA", "WIT"]);
/** Status of publicly visible data (Rejected and Discontinued are never shown). */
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

/** Shape of `Pattern` from @workspace/schedule. */
export const PatternSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("weekly"), days: z.array(DaySchema) }),
  z.object({
    kind: z.literal("monthly"),
    day: DaySchema,
    weeksOfMonth: z.array(z.number().int()),
  }),
  z.object({ kind: z.literal("one_off"), date: DateSchema }),
]);

/** Shape of `LectureTiming` from @workspace/schedule. */
export const LectureTimingSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fixed"), time: TimeSchema }),
  z.object({ kind: z.literal("after_prayer"), prayer: PrayerNameSchema }),
]);

/** Just enough Speaker data for Occurrence cards and avatar lists. */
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
  /** Start time, local to the Place. */
  startTime: TimeSchema,
  /** Absolute start time, ISO. */
  start: z.iso.datetime(),
  /** Time estimated from prayer times ("~"). */
  estimate: z.boolean(),
  cancelled: z.boolean(),
  changed: z.boolean(),
  /** Effective Speakers for this Occurrence. */
  speakers: z.array(SpeakerSummarySchema),
  /** Speakers per the pattern, only when this Occurrence has a Speaker change. */
  originalSpeakers: z.array(SpeakerSummarySchema).nullable(),
  /** Exceptions in effect (excluding Rejected). Proposed ones show as "info jamaah". */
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
  /** Regular Speakers per the pattern. */
  speakers: z.array(SpeakerSummarySchema),
  occurrences: z.array(OccurrenceSchema),
});
export type LectureWithOccurrences = z.infer<typeof LectureWithOccurrencesSchema>;
