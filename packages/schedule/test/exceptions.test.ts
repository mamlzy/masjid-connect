import { describe, expect, it } from "vitest";

import {
  EXCEPTION_DAY_LIMIT,
  occurrenceEditable,
  type Lecture,
  type SchedulePlace,
} from "../src/index.ts";

const JAKARTA: SchedulePlace = { lat: -6.1754, lng: 106.8272, timeZone: "WIB" };
const JAYAPURA: SchedulePlace = { lat: -2.5337, lng: 140.7181, timeZone: "WIT" };

/** Tiap Rabu 19:30. 2026-12-16 adalah Rabu. */
const WEDNESDAY_NIGHT: Lecture<string> = {
  pattern: { kind: "weekly", days: ["wednesday"] },
  timing: { kind: "fixed", time: "19:30" },
  speakers: [],
};

describe("sesiBisaDiubah: Perubahan hanya untuk Sesi dalam 30 hari ke depan", () => {
  it("batasnya 30 hari", () => {
    expect(EXCEPTION_DAY_LIMIT).toBe(30);
  });

  it.each<[string, string, string, ReturnType<typeof occurrenceEditable>["result"]]>([
    ["Sesi besok", "2026-12-15T19:00:00+07:00", "2026-12-16", "allowed"],
    ["Sesi hari ini yang belum mulai", "2026-12-16T19:00:00+07:00", "2026-12-16", "allowed"],
    ["Sesi hari ini yang sudah mulai", "2026-12-16T19:30:00+07:00", "2026-12-16", "already_past"],
    ["Sesi pekan lalu", "2026-12-15T19:00:00+07:00", "2026-12-09", "already_past"],
    // 2027-01-13 = hari ini + 29, 2027-01-20 = hari ini + 36.
    ["Sesi 29 hari lagi", "2026-12-15T19:00:00+07:00", "2027-01-13", "allowed"],
    ["Sesi 36 hari lagi", "2026-12-15T19:00:00+07:00", "2027-01-20", "too_far"],
    ["tanggal tanpa Sesi", "2026-12-15T19:00:00+07:00", "2026-12-17", "no_occurrence"],
  ])("%s", (_, now, date, result) => {
    expect(
      occurrenceEditable({ lecture: WEDNESDAY_NIGHT, place: JAKARTA, date, now: new Date(now) })
        .result,
    ).toBe(result);
  });

  it("hari ke-30 masih boleh, hari ke-31 tidak", () => {
    const daily: Lecture<string> = {
      pattern: {
        kind: "weekly",
        days: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
      },
      timing: { kind: "fixed", time: "19:30" },
      speakers: [],
    };
    const now = new Date("2026-12-16T08:00:00+07:00");
    const check = (date: string) =>
      occurrenceEditable({ lecture: daily, place: JAKARTA, date, now }).result;
    expect(check("2027-01-15")).toBe("allowed");
    expect(check("2027-01-16")).toBe("too_far");
  });

  it("hari ini dihitung di zona Tempat", () => {
    // 2026-12-16 23:00 WIB = 2026-12-17 01:00 WIT: Sesi Rabu di Jayapura sudah lewat.
    const now = new Date("2026-12-16T23:00:00+07:00");
    expect(
      occurrenceEditable({ lecture: WEDNESDAY_NIGHT, place: JAYAPURA, date: "2026-12-16", now })
        .result,
    ).toBe("already_past");
  });

  it("mengembalikan Sesi menurut pola bila boleh", () => {
    const r = occurrenceEditable({
      lecture: WEDNESDAY_NIGHT,
      place: JAKARTA,
      date: "2026-12-16",
      now: new Date("2026-12-15T19:00:00+07:00"),
    });
    expect(r).toMatchObject({
      result: "allowed",
      occurrence: { date: "2026-12-16", startTime: "19:30", cancelled: false },
    });
  });
});
