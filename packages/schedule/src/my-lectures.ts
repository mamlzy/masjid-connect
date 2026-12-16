import { weekOf, type Day, type DateOption } from "./dates.ts";
import {
  computeOccurrences,
  type Lecture,
  type Exception,
  type Occurrence,
} from "./occurrences.ts";
import { TIME_GROUPS, timeGroup, type TimeGroup } from "./time-groups.ts";
import { localDate, type Time, type TimeZone } from "./time-zones.ts";

/** Kajian dengan id; kolom lain (judul, audiens, ...) dikembalikan apa adanya. */
export type MyLecturesLecture<P> = Lecture<P> & { id: string };

/** Tempat dengan id dan lokasi; kolom lain (nama, jenis) dikembalikan apa adanya. */
export type MyLecturesPlace = {
  id: string;
  location: { lat: number; lng: number };
  timeZone: TimeZone;
};

/** Perubahan yang tercatat (Ditolak sudah dibuang), urut waktu dibuat. */
export type RecordedException<P> = Exception<P> & {
  id: string;
  status: "proposed" | "verified";
};

/**
 * Semua yang dibutuhkan untuk menyusun Kajianku dalam `rentang`: Kajian kandidat beserta
 * Tempat dan Perubahan-nya, apa yang diikuti, dan Kehadiran Pengguna.
 */
export type MyLecturesData<
  K extends MyLecturesLecture<P>,
  T extends MyLecturesPlace,
  P extends { id: string },
> = {
  /** Tanggal lokal Tempat yang Perubahan dan Kehadirannya termuat, inklusif. */
  range: { from: DateOption; until: DateOption };
  lectures: { lecture: K; place: T; exceptions: RecordedException<P>[] }[];
  followedSpeakers: string[];
  followedPlaces: string[];
  attended: { lectureId: string; date: DateOption }[];
};

/** Sesi dalam bentuk JSON (seperti keluaran API). */
export type MyLecturesOccurrence<P> = {
  date: DateOption;
  day: Day;
  startTime: Time;
  /** ISO. */
  start: string;
  estimate: boolean;
  cancelled: boolean;
  changed: boolean;
  speakers: P[];
  originalSpeakers: P[] | null;
  exceptions: { id: string; kind: Exception<P>["kind"]; status: "proposed" | "verified" }[];
};

/** Sesi dari `hitungSesi` ke bentuk JSON keluaran API. */
export function occurrenceToJson<P>(
  s: Occurrence<P, RecordedException<P>>,
): MyLecturesOccurrence<P> {
  return {
    date: s.date,
    day: s.day,
    startTime: s.startTime,
    start: s.start.toISOString(),
    estimate: s.estimate,
    cancelled: s.cancelled,
    changed: s.changed,
    speakers: s.speakers,
    originalSpeakers: s.originalSpeakers ?? null,
    exceptions: s.exceptions.map(({ id, kind, status }) => ({ id, kind, status })),
  };
}

export type MyLectures<K, T, P> = {
  today: DateOption;
  now: string;
  days: {
    date: DateOption;
    day: Day;
    groups: {
      timing: TimeGroup;
      occurrences: {
        lecture: K;
        place: T;
        occurrence: MyLecturesOccurrence<P>;
        attended: boolean;
      }[];
    }[];
  }[];
};

/**
 * Timeline Kajianku sepekan (Senin..Ahad yang memuat `tanggal`, atau hari ini WIB).
 * Sesi ikut bila Tempat-nya diikuti, Pemateri tetap Kajian-nya diikuti, atau Pemateri
 * efektif Sesi itu (ganti Pemateri) diikuti. Dipakai server (`kajianku.pekan`) dan klien
 * saat offline, supaya hasilnya sama persis.
 */
export function buildMyLectures<
  K extends MyLecturesLecture<P>,
  T extends MyLecturesPlace,
  P extends { id: string },
>(
  data: MyLecturesData<K, T, P>,
  { nowInstant: now, date }: { nowInstant: Date; date?: DateOption },
): MyLectures<K, T, P> {
  const today = localDate(now, "WIB");
  const weekDays = weekOf(date ?? today);
  const range = { from: weekDays[0]!.date, until: weekDays[6]!.date };
  const attended = new Set(data.attended.map((h) => `${h.lectureId}|${h.date}`));

  const all = followedOccurrences(data, range).map(({ lecture, place, occurrence: s }) => ({
    timing: timeGroup({ ...place.location, timeZone: place.timeZone }, s.date, s.startTime),
    item: {
      lecture,
      place,
      occurrence: occurrenceToJson(s),
      attended: attended.has(`${lecture.id}|${s.date}`),
    },
  }));
  // Urut waktu mulai; bila sama, menurut id Kajian supaya server dan klien sama.
  const sorted = all.toSorted(
    (a, b) =>
      a.item.occurrence.start.localeCompare(b.item.occurrence.start) ||
      a.item.lecture.id.localeCompare(b.item.lecture.id),
  );

  return {
    today,
    now: now.toISOString(),
    days: weekDays.map(({ date: t, day }) => ({
      date: t,
      day,
      groups: TIME_GROUPS.flatMap((timing) => {
        const occurrences = sorted
          .filter((x) => x.item.occurrence.date === t && x.timing === timing)
          .map((x) => x.item);
        return occurrences.length ? [{ timing, occurrences }] : [];
      }),
    })),
  };
}

/**
 * Sesi dalam `rentang` yang ikut Kajianku: Tempat-nya diikuti, Pemateri tetap Kajian-nya
 * diikuti, atau Pemateri efektif Sesi itu (ganti Pemateri) diikuti. Termasuk Sesi libur.
 * Dipakai `susunKajianku` dan pengingat push di server.
 */
export function followedOccurrences<
  K extends MyLecturesLecture<P>,
  T extends MyLecturesPlace,
  P extends { id: string },
>(
  data: Pick<MyLecturesData<K, T, P>, "lectures" | "followedSpeakers" | "followedPlaces">,
  range: { from: DateOption; until: DateOption },
): { lecture: K; place: T; occurrence: Occurrence<P, RecordedException<P>> }[] {
  const speakerId = new Set(data.followedSpeakers);
  const placeId = new Set(data.followedPlaces);
  return data.lectures.flatMap(({ lecture, place, exceptions }) => {
    const location = { ...place.location, timeZone: place.timeZone };
    const followAll = placeId.has(place.id) || lecture.speakers.some((p) => speakerId.has(p.id));
    return computeOccurrences({ lecture, exceptions, place: location, range })
      .filter((s) => followAll || s.speakers.some((p) => speakerId.has(p.id)))
      .map((occurrence) => ({ lecture, place, occurrence }));
  });
}
