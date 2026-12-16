import { dayOf, datesWithin, type Day, type DateOption } from "./dates.ts";
import { prayerSchedule, type PrayerName } from "./prayer-times.ts";
import { instantToLocalTime, localTimeToInstant, type Time, type TimeZone } from "./time-zones.ts";

/** Selisih "ba'da sholat X" dari waktu sholat X. */
export const AFTER_PRAYER_MINUTES = 15;

export type Pattern =
  /** Kajian Rutin mingguan: satu atau beberapa hari. */
  | { kind: "weekly"; days: Day[] }
  /** Kajian Rutin bulanan: kemunculan ke-N hari itu dalam bulan kalender (1-5). */
  | { kind: "monthly"; day: Day; weeksOfMonth: number[] }
  /** Kajian Sekali. */
  | { kind: "one_off"; date: DateOption };

export type LectureTiming =
  /** Jam pasti dalam waktu lokal Tempat. */
  | { kind: "fixed"; time: Time }
  /** "Ba'da sholat X": diperkirakan waktu sholat X + 15 menit. */
  | { kind: "after_prayer"; prayer: PrayerName };

/** Bagian Kajian yang dibutuhkan untuk menghitung Sesi. `P` adalah bentuk Pemateri milik pemanggil. */
export type Lecture<P> = {
  pattern: Pattern;
  timing: LectureTiming;
  speakers: P[];
};

/**
 * Pengecualian untuk satu Sesi. Kolom tambahan (id, status, pengusul) boleh ada dan
 * dikembalikan apa adanya di `Sesi.perubahan`.
 */
export type Exception<P> =
  | { date: DateOption; kind: "cancelled" }
  | { date: DateOption; kind: "speaker_changed"; speakers: P[] }
  | { date: DateOption; kind: "time_changed"; time: Time };

export type SchedulePlace = { lat: number; lng: number; timeZone: TimeZone };

export type Occurrence<P, C extends Exception<P> = Exception<P>> = {
  date: DateOption;
  day: Day;
  /** Jam mulai dalam waktu lokal Tempat. */
  startTime: Time;
  /** Waktu mulai absolut. */
  start: Date;
  /** Jam mulai diperkirakan dari waktu sholat (tampil dengan "~"). */
  estimate: boolean;
  /** Pemateri efektif untuk Sesi ini. */
  speakers: P[];
  /** Pemateri menurut pola, hanya ada bila Sesi ini ganti Pemateri. */
  originalSpeakers?: P[];
  cancelled: boolean;
  /** Ada Perubahan apa pun pada Sesi ini. */
  changed: boolean;
  /** Perubahan yang berlaku pada Sesi ini, urut sesuai masukan. */
  exceptions: C[];
};

export type ComputeOccurrencesInput<P, C extends Exception<P>> = {
  lecture: Lecture<P>;
  exceptions?: C[];
  place: SchedulePlace;
  /** Rentang tanggal lokal Tempat, kedua ujung termasuk. */
  range: { from: DateOption; until: DateOption };
};

export function computeOccurrences<P, C extends Exception<P> = Exception<P>>({
  lecture,
  exceptions = [],
  place,
  range,
}: ComputeOccurrencesInput<P, C>): Occurrence<P, C>[] {
  return datesWithin(range.from, range.until)
    .filter((t) => matchesPattern(lecture.pattern, t))
    .map((date) => {
      const appliesOn = exceptions.filter((p) => p.date === date);
      const occurrence: Occurrence<P, C> = {
        date,
        day: dayOf(date),
        ...startsByPattern(lecture.timing, place, date),
        speakers: lecture.speakers,
        cancelled: false,
        changed: appliesOn.length > 0,
        exceptions: appliesOn,
      };
      for (const p of appliesOn) {
        switch (p.kind) {
          case "cancelled":
            occurrence.cancelled = true;
            break;
          case "speaker_changed":
            occurrence.originalSpeakers = lecture.speakers;
            occurrence.speakers = p.speakers;
            break;
          case "time_changed":
            occurrence.startTime = p.time;
            occurrence.start = localTimeToInstant(date, p.time, place.timeZone);
            occurrence.estimate = false;
            break;
        }
      }
      return occurrence;
    });
}

function matchesPattern(pattern: Pattern, date: DateOption): boolean {
  switch (pattern.kind) {
    case "weekly":
      return pattern.days.includes(dayOf(date));
    case "monthly": {
      // Hari ke-1..7 dalam bulan adalah kemunculan pertama, 8..14 kedua, dst.
      const nthOccurrence = Math.ceil(Number(date.slice(8, 10)) / 7);
      return dayOf(date) === pattern.day && pattern.weeksOfMonth.includes(nthOccurrence);
    }
    case "one_off":
      return date === pattern.date;
  }
}

function startsByPattern(
  timing: LectureTiming,
  place: SchedulePlace,
  date: DateOption,
): { startTime: Time; start: Date; estimate: boolean } {
  if (timing.kind === "fixed") {
    return {
      startTime: timing.time,
      start: localTimeToInstant(date, timing.time, place.timeZone),
      estimate: false,
    };
  }
  const prayer = prayerSchedule(place, date)[timing.prayer].at;
  const start = new Date(prayer.getTime() + AFTER_PRAYER_MINUTES * 60_000);
  return { startTime: instantToLocalTime(start, place.timeZone), start, estimate: true };
}
