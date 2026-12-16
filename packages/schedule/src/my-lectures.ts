import { weekOf, type Day, type LocalDate } from "./dates.ts";
import {
  computeOccurrences,
  type Lecture,
  type Exception,
  type Occurrence,
} from "./occurrences.ts";
import { TIME_GROUPS, timeGroup, type TimeGroup } from "./time-groups.ts";
import { localDate, type Time, type TimeZone } from "./time-zones.ts";

/** Lecture with an id; other fields (title, audience, ...) are returned as is. */
export type MyLecturesLecture<P> = Lecture<P> & { id: string };

/** Place with an id and location; other fields (name, kind) are returned as is. */
export type MyLecturesPlace = {
  id: string;
  location: { lat: number; lng: number };
  timeZone: TimeZone;
};

/** Recorded Exceptions (Rejected ones already removed), ordered by creation time. */
export type RecordedException<P> = Exception<P> & {
  id: string;
  status: "proposed" | "verified";
};

/**
 * Everything needed to build My Lectures within `range`: candidate Lectures with their
 * Place and Exceptions, what is followed, and the User's Attendance.
 */
export type MyLecturesData<
  K extends MyLecturesLecture<P>,
  T extends MyLecturesPlace,
  P extends { id: string },
> = {
  /** Place-local dates whose Exceptions and Attendance are loaded, inclusive. */
  range: { from: LocalDate; until: LocalDate };
  lectures: { lecture: K; place: T; exceptions: RecordedException<P>[] }[];
  followedSpeakers: string[];
  followedPlaces: string[];
  attended: { lectureId: string; date: LocalDate }[];
};

/** Occurrence in JSON form (as the API outputs it). */
export type MyLecturesOccurrence<P> = {
  date: LocalDate;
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

/** Occurrence from `computeOccurrences` to the API's JSON output form. */
export function occurrenceToJson<P>(
  occurrence: Occurrence<P, RecordedException<P>>,
): MyLecturesOccurrence<P> {
  return {
    date: occurrence.date,
    day: occurrence.day,
    startTime: occurrence.startTime,
    start: occurrence.start.toISOString(),
    estimate: occurrence.estimate,
    cancelled: occurrence.cancelled,
    changed: occurrence.changed,
    speakers: occurrence.speakers,
    originalSpeakers: occurrence.originalSpeakers ?? null,
    exceptions: occurrence.exceptions.map(({ id, kind, status }) => ({ id, kind, status })),
  };
}

export type MyLectures<K, T, P> = {
  today: LocalDate;
  now: string;
  days: {
    date: LocalDate;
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
 * My Lectures timeline for one week (Monday..Sunday containing `date`, or today in WIB).
 * An Occurrence is included when its Place is followed, its Lecture's regular Speaker is
 * followed, or that Occurrence's effective Speaker (speaker change) is followed. Used by the
 * server (`myLectures.week`) and by the client when offline, so the results match exactly.
 */
export function buildMyLectures<
  K extends MyLecturesLecture<P>,
  T extends MyLecturesPlace,
  P extends { id: string },
>(
  data: MyLecturesData<K, T, P>,
  { nowInstant: now, date }: { nowInstant: Date; date?: LocalDate },
): MyLectures<K, T, P> {
  const today = localDate(now, "WIB");
  const weekDays = weekOf(date ?? today);
  const range = { from: weekDays[0]!.date, until: weekDays[6]!.date };
  const attended = new Set(
    data.attended.map((attendance) => `${attendance.lectureId}|${attendance.date}`),
  );

  const all = followedOccurrences(data, range).map(({ lecture, place, occurrence: s }) => ({
    timing: timeGroup({ ...place.location, timeZone: place.timeZone }, s.date, s.startTime),
    item: {
      lecture,
      place,
      occurrence: occurrenceToJson(s),
      attended: attended.has(`${lecture.id}|${s.date}`),
    },
  }));
  // Sort by start time; on ties, by Lecture id so server and client agree.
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
 * Occurrences within `range` that belong in My Lectures: their Place is followed, their
 * Lecture's regular Speaker is followed, or that Occurrence's effective Speaker (speaker
 * change) is followed. Includes cancelled Occurrences. Used by `buildMyLectures` and by
 * push reminders on the server.
 */
export function followedOccurrences<
  K extends MyLecturesLecture<P>,
  T extends MyLecturesPlace,
  P extends { id: string },
>(
  data: Pick<MyLecturesData<K, T, P>, "lectures" | "followedSpeakers" | "followedPlaces">,
  range: { from: LocalDate; until: LocalDate },
): { lecture: K; place: T; occurrence: Occurrence<P, RecordedException<P>> }[] {
  const speakerId = new Set(data.followedSpeakers);
  const placeId = new Set(data.followedPlaces);
  return data.lectures.flatMap(({ lecture, place, exceptions }) => {
    const location = { ...place.location, timeZone: place.timeZone };
    const followAll =
      placeId.has(place.id) || lecture.speakers.some((speaker) => speakerId.has(speaker.id));
    return computeOccurrences({ lecture, exceptions, place: location, range })
      .filter(
        (occurrence) =>
          followAll || occurrence.speakers.some((speaker) => speakerId.has(speaker.id)),
      )
      .map((occurrence) => ({ lecture, place, occurrence }));
  });
}
