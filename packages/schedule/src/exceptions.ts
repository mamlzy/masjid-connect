import { addDays, type DateOption } from "./dates.ts";
import {
  computeOccurrences,
  type Lecture,
  type Occurrence,
  type SchedulePlace,
} from "./occurrences.ts";
import { localDate } from "./time-zones.ts";

/** Perubahan hanya boleh dicatat untuk Sesi sampai sekian hari setelah hari ini (lokal Tempat). */
export const EXCEPTION_DAY_LIMIT = 30;

export type OccurrenceEditable<P> =
  | { result: "allowed"; occurrence: Occurrence<P> }
  /** Sesi sudah dimulai atau tanggalnya sudah lewat. */
  | { result: "already_past" }
  /** Lebih dari BATAS_HARI_PERUBAHAN hari ke depan. */
  | { result: "too_far" }
  /** Pola Kajian tidak jatuh pada tanggal itu. */
  | { result: "no_occurrence" };

/**
 * Apakah Sesi Kajian pada `tanggal` (lokal Tempat) boleh diberi Perubahan pada saat
 * `sekarang`: Sesi menurut pola harus ada, belum dimulai, dan paling jauh
 * BATAS_HARI_PERUBAHAN hari setelah hari ini di zona Tempat.
 */
export function occurrenceEditable<P>({
  lecture,
  place,
  date,
  now,
}: {
  lecture: Lecture<P>;
  place: SchedulePlace;
  date: DateOption;
  now: Date;
}): OccurrenceEditable<P> {
  const today = localDate(now, place.timeZone);
  if (date < today) return { result: "already_past" };
  if (date > addDays(today, EXCEPTION_DAY_LIMIT)) return { result: "too_far" };
  const [occurrence] = computeOccurrences({ lecture, place, range: { from: date, until: date } });
  if (!occurrence) return { result: "no_occurrence" };
  if (occurrence.start.getTime() <= now.getTime()) return { result: "already_past" };
  return { result: "allowed", occurrence };
}
