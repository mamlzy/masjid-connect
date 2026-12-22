import { describe, expect, it } from "vitest";

import {
  AUDIENCE_LABEL,
  EXCEPTION_KIND_LABEL,
  FACILITY_LABEL,
  PLACE_KIND_LABEL,
  PRAYER_LABEL,
  REPORT_REASON_LABEL,
  STATUS_LABEL,
  THEME_LABEL,
} from "../src/label.ts";
import {
  exceptionKind,
  lectureAudience,
  lectureStatus,
  placeFacility,
  placeKind,
  reportReason,
  userTheme,
} from "../src/schema/index.ts";

// ADR 0007: the database speaks English, the UI only ever shows these Indonesian names.
describe("Indonesian labels for English enum values", () => {
  it.each([
    {
      name: "place_kind",
      values: placeKind.enumValues,
      label: PLACE_KIND_LABEL,
      expected: ["Masjid", "Musholla", "Gedung", "Ruang Terbuka"],
    },
    {
      name: "place_facility",
      values: placeFacility.enumValues,
      label: FACILITY_LABEL,
      expected: ["Parkir motor", "Parkir mobil", "Area akhwat", "AC", "Tempat wudhu"],
    },
    {
      name: "lecture_audience",
      values: lectureAudience.enumValues,
      label: AUDIENCE_LABEL,
      expected: ["Umum", "Khusus muslimah", "Khusus ikhwan"],
    },
    {
      name: "lecture_status",
      values: lectureStatus.enumValues,
      label: STATUS_LABEL,
      expected: ["Usulan", "Terverifikasi", "Ditolak", "Berhenti", "Ditarik"],
    },
    {
      name: "exception_kind",
      values: exceptionKind.enumValues,
      label: EXCEPTION_KIND_LABEL,
      expected: ["Libur", "Ganti Pemateri", "Ganti jam"],
    },
    {
      name: "report_reason",
      values: reportReason.enumValues,
      label: REPORT_REASON_LABEL,
      expected: ["Tidak pantas", "Spam"],
    },
    {
      name: "user_theme",
      values: userTheme.enumValues,
      label: THEME_LABEL,
      expected: ["Sistem", "Terang", "Gelap"],
    },
  ])("$name", ({ values, label, expected }) => {
    expect(values.map((v) => (label as Record<string, string>)[v])).toEqual(expected);
  });

  it("prayers keep their Indonesian names", () => {
    expect(
      ["fajr", "dhuhr", "asr", "maghrib", "isha"].map((prayer) => PRAYER_LABEL[prayer as never]),
    ).toEqual(["Subuh", "Dzuhur", "Ashar", "Maghrib", "Isya"]);
  });
});
