import { lectures, places } from "@workspace/db";
import type { Time } from "@workspace/schedule";
import { and, eq, isNotNull, type SQL } from "drizzle-orm";
import { z } from "zod";

/** Occurrence discovery filter (Home, and later the Map chips). All optional. */
export const OccurrenceFilterSchema = z.object({
  /** Hide Lectures or Places that are still Proposed. */
  verifiedOnly: z.boolean().optional(),
  /** Only women-only Lectures. */
  womenOnly: z.boolean().optional(),
  /** Only Lectures with a livestream link. */
  hasLivestream: z.boolean().optional(),
  /** Occurrence start-time ranges (Place local time). Empty or omitted: all. */
  timings: z.array(z.enum(["morning", "afternoon", "evening"])).optional(),
});

export type OccurrenceFilter = z.infer<typeof OccurrenceFilterSchema>;

/** SQL conditions on `lectures` + `places` (already joined) for filters that do not need the Occurrence. */
export function filterConditions(filter: OccurrenceFilter = {}): SQL | undefined {
  return and(
    filter.verifiedOnly ? eq(lectures.status, "verified") : undefined,
    filter.verifiedOnly ? eq(places.status, "verified") : undefined,
    filter.womenOnly ? eq(lectures.audience, "women") : undefined,
    filter.hasLivestream ? isNotNull(lectures.livestreamUrl) : undefined,
  );
}

/** Morning before 11:00, afternoon before 18:00, evening otherwise. */
export function timeRange(time: Time): "morning" | "afternoon" | "evening" {
  if (time < "11:00") return "morning";
  if (time < "18:00") return "afternoon";
  return "evening";
}

/** Filters that depend on the Occurrence (time after Exceptions are applied). */
export function matchesOccurrenceFilter(
  occurrence: { startTime: Time },
  filter: OccurrenceFilter = {},
): boolean {
  return !filter.timings?.length || filter.timings.includes(timeRange(occurrence.startTime));
}
