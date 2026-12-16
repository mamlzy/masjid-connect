import { describe, expect, it } from "vitest";

import {
  buildMyLectures,
  type MyLecturesData,
  type Pattern,
  type LectureTiming,
} from "../src/index.ts";

// My Lectures data as stored for offline use, rebuilt on the client with the schedule module.

const fauzan = { id: "p-fauzan", name: "Ahmad Fauzan" };
const rizal = { id: "p-rizal", name: "Rizal Maulana" };
const istiqlal = {
  id: "t-istiqlal",
  name: "Istiqlal",
  location: { lat: -6.1702, lng: 106.8313 },
  timeZone: "WIB" as const,
};
const cutMeutia = {
  id: "t-cut-meutia",
  name: "Cut Meutia",
  location: { lat: -6.1867, lng: 106.8335 },
  timeZone: "WIB" as const,
};

const data: MyLecturesData<
  {
    id: string;
    title: string;
    pattern: Pattern;
    timing: LectureTiming;
    speakers: (typeof fauzan)[];
  },
  typeof istiqlal,
  typeof fauzan
> = {
  range: { from: "2026-12-14", until: "2027-01-10" },
  followedSpeakers: [fauzan.id],
  followedPlaces: [istiqlal.id],
  attended: [{ lectureId: "k-tafsir", date: "2026-12-15" }],
  lectures: [
    {
      // Place followed: all Occurrences are included.
      lecture: {
        id: "k-tafsir",
        title: "Tafsir Juz 'Amma",
        pattern: { kind: "weekly", days: ["tuesday", "thursday"] },
        timing: { kind: "fixed", time: "19:30" },
        speakers: [rizal],
      },
      place: istiqlal,
      exceptions: [{ id: "u-libur", date: "2026-12-17", kind: "cancelled", status: "proposed" }],
    },
    {
      // Regular Speaker followed.
      lecture: {
        id: "k-sirah",
        title: "Sirah Nabawiyah",
        pattern: { kind: "weekly", days: ["wednesday"] },
        timing: { kind: "fixed", time: "16:00" },
        speakers: [fauzan],
      },
      place: cutMeutia,
      exceptions: [],
    },
    {
      // Not followed, except the Saturday Occurrence whose substitute Speaker is followed.
      lecture: {
        id: "k-kahfi",
        title: "Tadabbur Al-Kahfi",
        pattern: { kind: "weekly", days: ["friday", "saturday"] },
        timing: { kind: "fixed", time: "09:00" },
        speakers: [rizal],
      },
      place: cutMeutia,
      exceptions: [
        {
          id: "u-ganti",
          date: "2026-12-19",
          kind: "speaker_changed",
          speakers: [fauzan],
          status: "verified",
        },
      ],
    },
  ],
};

/** date -> [time group, title, time] */
function compact(result: {
  days: {
    date: string;
    groups: {
      timing: string;
      occurrences: { lecture: { title: string }; occurrence: { startTime: string } }[];
    }[];
  }[];
}) {
  return Object.fromEntries(
    result.days
      .filter((day) => day.groups.length)
      .map((day) => [
        day.date,
        day.groups.flatMap((group) =>
          group.occurrences.map((occurrence) => [
            group.timing,
            occurrence.lecture.title,
            occurrence.occurrence.startTime,
          ]),
        ),
      ]),
  );
}

describe("buildMyLectures: one-week timeline from followed data", () => {
  it("arranges this week's Occurrences by day and prayer time, per the Follow rules", () => {
    const result = buildMyLectures(data, { nowInstant: new Date("2026-12-15T19:00:00+07:00") });

    expect(result.today).toBe("2026-12-15");
    expect(result.now).toBe("2026-12-15T12:00:00.000Z");
    expect(result.days.map((day) => `${day.day} ${day.date}`)).toEqual([
      "monday 2026-12-14",
      "tuesday 2026-12-15",
      "wednesday 2026-12-16",
      "thursday 2026-12-17",
      "friday 2026-12-18",
      "saturday 2026-12-19",
      "sunday 2026-12-20",
    ]);
    expect(compact(result)).toEqual({
      "2026-12-15": [["isha", "Tafsir Juz 'Amma", "19:30"]],
      "2026-12-16": [["asr", "Sirah Nabawiyah", "16:00"]],
      "2026-12-17": [["isha", "Tafsir Juz 'Amma", "19:30"]],
      "2026-12-19": [["morning", "Tadabbur Al-Kahfi", "09:00"]],
    });
  });

  it("Occurrences in API output form: ISO, compact Exceptions, Attendance", () => {
    const result = buildMyLectures(data, { nowInstant: new Date("2026-12-15T19:00:00+07:00") });
    const occurrence = (date: string) =>
      result.days.find((day) => day.date === date)!.groups[0]!.occurrences[0]!;

    expect(occurrence("2026-12-15")).toMatchObject({
      place: istiqlal,
      attended: true,
      occurrence: { start: "2026-12-15T12:30:00.000Z", originalSpeakers: null, exceptions: [] },
    });
    expect(occurrence("2026-12-17")).toMatchObject({
      attended: false,
      occurrence: {
        cancelled: true,
        exceptions: [{ id: "u-libur", kind: "cancelled", status: "proposed" }],
      },
    });
    expect(occurrence("2026-12-19").occurrence).toMatchObject({
      speakers: [fauzan],
      originalSpeakers: [rizal],
    });
  });

  it("another week is chosen by date; today still comes from the WIB clock", () => {
    const result = buildMyLectures(data, {
      nowInstant: new Date("2026-12-20T23:30:00+07:00"),
      date: "2026-12-22",
    });

    expect(result.today).toBe("2026-12-20");
    expect(result.days[0]!.date).toBe("2026-12-21");
    expect(compact(result)).toEqual({
      "2026-12-22": [["isha", "Tafsir Juz 'Amma", "19:30"]],
      "2026-12-23": [["asr", "Sirah Nabawiyah", "16:00"]],
      "2026-12-24": [["isha", "Tafsir Juz 'Amma", "19:30"]],
    });
  });
});
