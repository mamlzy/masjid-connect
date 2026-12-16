import { lectures, places } from "@workspace/db";
import type { Time } from "@workspace/schedule";
import { and, eq, isNotNull, type SQL } from "drizzle-orm";
import { z } from "zod";

/** Filter penemuan Sesi (Beranda, dan nanti chip Peta). Semua opsional. */
export const OccurrenceFilterSchema = z.object({
  /** Sembunyikan Kajian atau Tempat yang masih Usulan. */
  verifiedOnly: z.boolean().optional(),
  /** Hanya Kajian khusus muslimah. */
  womenOnly: z.boolean().optional(),
  /** Hanya Kajian yang punya link live. */
  hasLivestream: z.boolean().optional(),
  /** Rentang jam mulai Sesi (lokal Tempat). Kosong atau tidak diisi: semua. */
  timings: z.array(z.enum(["morning", "afternoon", "evening"])).optional(),
});

export type OccurrenceFilter = z.infer<typeof OccurrenceFilterSchema>;

/** Syarat SQL atas `kajian` + `tempat` (sudah di-join) untuk filter yang tidak butuh Sesi. */
export function filterConditions(filter: OccurrenceFilter = {}): SQL | undefined {
  return and(
    filter.verifiedOnly ? eq(lectures.status, "verified") : undefined,
    filter.verifiedOnly ? eq(places.status, "verified") : undefined,
    filter.womenOnly ? eq(lectures.audience, "women") : undefined,
    filter.hasLivestream ? isNotNull(lectures.livestreamUrl) : undefined,
  );
}

/** Pagi sebelum 11:00, siang sebelum 18:00, sisanya malam. */
export function timeRange(time: Time): "morning" | "afternoon" | "evening" {
  if (time < "11:00") return "morning";
  if (time < "18:00") return "afternoon";
  return "evening";
}

/** Filter yang bergantung pada Sesi (jam setelah Perubahan diterapkan). */
export function matchesOccurrenceFilter(
  occurrence: { startTime: Time },
  filter: OccurrenceFilter = {},
): boolean {
  return !filter.timings?.length || filter.timings.includes(timeRange(occurrence.startTime));
}
