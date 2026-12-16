import { dayOf, dayName, addDays, type DateOption } from "@workspace/schedule";

/** Chip penemuan di Peta dan Beranda. */
export type Chip = "verified" | "today" | "women" | "morning" | "afternoon" | "evening" | "live";

/** Filter Sesi yang diterima `sesi.sekitar`, `sesi.diArea`, dan `peta.tempat`. */
export interface OccurrenceFilter {
  verifiedOnly?: boolean;
  womenOnly?: boolean;
  hasLivestream?: boolean;
  timings?: ("morning" | "afternoon" | "evening")[];
}

const RANGES = ["morning", "afternoon", "evening"] as const;

/**
 * Chip yang aktif menjadi filter API. `filter` undefined bila tidak ada syarat, supaya
 * kunci cache query sama dengan tanpa filter. "Hari ini" bukan syarat Kajian; ia memilih
 * rentang tanggal (`hariIni`).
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

/** Pilihan hari Beranda: `jumlah` hari mulai `hariIni`, "Hari ini", "Besok", lalu nama hari. */
export function dayChoices(today: DateOption, count = 7): { date: DateOption; label: string }[] {
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i);
    const label = i === 0 ? "Hari ini" : i === 1 ? "Besok" : dayName(dayOf(date));
    return { date, label };
  });
}
