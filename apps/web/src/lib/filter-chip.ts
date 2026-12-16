import { dayOf, dayName, addDays, type DateOption } from "@workspace/schedule";

/** Discovery chips on Map and Home. */
export type Chip = "verified" | "today" | "women" | "morning" | "afternoon" | "evening" | "live";

/** Occurrence filter taken by `occurrence.nearby`, `occurrence.inArea` and `map.places`. */
export interface OccurrenceFilter {
  verifiedOnly?: boolean;
  womenOnly?: boolean;
  hasLivestream?: boolean;
  timings?: ("morning" | "afternoon" | "evening")[];
}

const RANGES = ["morning", "afternoon", "evening"] as const;

/**
 * Active chips as the API filter. `filter` is undefined when there is no condition, so the
 * query cache key is the same as without a filter. "Hari ini" is not a Lecture condition; it
 * picks the date range (`today`).
 */
export function filterFromChip(chip: Iterable<Chip>): {
  filter: OccurrenceFilter | undefined;
  today: boolean;
} {
  const active = new Set(chip);
  const filter: OccurrenceFilter = {};
  if (active.has("verified")) filter.verifiedOnly = true;
  if (active.has("women")) filter.womenOnly = true;
  if (active.has("live")) filter.hasLivestream = true;
  const timings = RANGES.filter((r) => active.has(r));
  if (timings.length) filter.timings = timings;
  return {
    filter: Object.keys(filter).length ? filter : undefined,
    today: active.has("today"),
  };
}

/** Home's day choices: `count` days from `today`, "Hari ini", "Besok", then day names. */
export function dayChoices(today: DateOption, count = 7): { date: DateOption; label: string }[] {
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i);
    const label = i === 0 ? "Hari ini" : i === 1 ? "Besok" : dayName(dayOf(date));
    return { date, label };
  });
}
