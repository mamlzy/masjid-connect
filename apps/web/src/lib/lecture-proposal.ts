import { genderFromHonorific, type Gender } from "@workspace/db/honorifics";
import { AUDIENCE_LABEL, PRAYER_LABEL } from "@workspace/db/label";
import {
  DAYS,
  dayName,
  formatDate,
  joinList,
  type Day,
  type PrayerName,
  type Pattern,
  type LectureTiming,
} from "@workspace/schedule";

import type { Inputs } from "@/lib/orpc";

export type LectureProposalInput = Inputs["lecture"]["propose"];

export type PatternKind = Pattern["kind"];
export type Audience = keyof typeof AUDIENCE_LABEL;

/** Speaker in the form: an existing one (from search) or a newly proposed one. */
export type SpeakerField =
  | { kind: "existing"; id: string; name: string; honorific: string | null; gender: Gender }
  | {
      kind: "new";
      key: string;
      name: string;
      honorific: string;
      alias: string;
      gender: Gender | null;
    };

export interface LectureFields {
  title: string;
  patternKind: PatternKind;
  weeklyDays: Day[];
  monthlyDay: Day | null;
  weeksOfMonth: number[];
  date: string;
  timingKind: LectureTiming["kind"];
  time: string;
  prayer: PrayerName | null;
  speakers: SpeakerField[];
  topic: string;
  audience: Audience;
  livestreamUrl: string;
  notes: string;
}

export const INITIAL_FIELDS: LectureFields = {
  title: "",
  patternKind: "weekly",
  weeklyDays: [],
  monthlyDay: null,
  weeksOfMonth: [],
  date: "",
  timingKind: "fixed",
  time: "",
  prayer: null,
  speakers: [],
  topic: "",
  audience: "general",
  livestreamUrl: "",
  notes: "",
};

export type FormField =
  | "title"
  | "pattern"
  | "timing"
  | "livestreamUrl"
  | `speakers.${string}.name`
  | `speakers.${string}.gender`;
export type FieldErrors = Partial<Record<FormField, string>>;

/** A new Speaker's gender: from the honorific, or the User's choice when it is neutral. */
export const newSpeakerGender = (speaker: Extract<SpeakerField, { kind: "new" }>) =>
  genderFromHonorific(speaker.honorific) ?? speaker.gender;

/**
 * Short message per field; same rules as the server (`lecture.propose`), so the User sees
 * the problem before submitting. `today` = today's date at the Place.
 */
export function validateFields(fields: LectureFields, today: string): FieldErrors {
  const wrong: FieldErrors = {};
  if (!fields.title.trim()) wrong.title = "Judul wajib diisi";

  if (fields.patternKind === "weekly" && !fields.weeklyDays.length) {
    wrong.pattern = "Pilih minimal satu hari";
  } else if (fields.patternKind === "monthly") {
    if (!fields.monthlyDay) wrong.pattern = "Pilih harinya";
    else if (!fields.weeksOfMonth.length) wrong.pattern = "Pilih minimal satu pekan";
  } else if (fields.patternKind === "one_off") {
    if (!fields.date) wrong.pattern = "Pilih tanggalnya";
    else if (fields.date < today) wrong.pattern = "Tanggal sudah lewat";
  }

  if (fields.timingKind === "fixed" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(fields.time)) {
    wrong.timing = fields.time ? "Jam tidak valid" : "Isi jamnya";
  } else if (fields.timingKind === "after_prayer" && !fields.prayer) {
    wrong.timing = "Pilih sholatnya";
  }

  if (fields.livestreamUrl.trim() && !/^https?:\/\/\S+\.\S+/.test(fields.livestreamUrl.trim())) {
    wrong.livestreamUrl = "Link live harus berupa URL";
  }

  for (const speaker of fields.speakers) {
    if (speaker.kind !== "new") continue;
    if (!speaker.name.trim()) wrong[`speakers.${speaker.key}.name`] = "Nama Pemateri wajib diisi";
    if (!newSpeakerGender(speaker)) wrong[`speakers.${speaker.key}.gender`] = "Pilih gender";
  }
  return wrong;
}

function patternFrom(fields: LectureFields): Pattern {
  switch (fields.patternKind) {
    case "weekly":
      return { kind: "weekly", days: DAYS.filter((day) => fields.weeklyDays.includes(day)) };
    case "monthly":
      return {
        kind: "monthly",
        day: fields.monthlyDay!,
        weeksOfMonth: fields.weeksOfMonth.toSorted((a, b) => a - b),
      };
    case "one_off":
      return { kind: "one_off", date: fields.date };
  }
}

const optional = (s: string) => s.trim() || undefined;

/** Fields that passed `validateFields` as the `lecture.propose` input. */
export function toInput(placeId: string, fields: LectureFields): LectureProposalInput {
  return {
    placeId,
    title: fields.title.trim(),
    pattern: patternFrom(fields),
    timing:
      fields.timingKind === "fixed"
        ? { kind: "fixed", time: fields.time }
        : { kind: "after_prayer", prayer: fields.prayer! },
    speakers: fields.speakers.map((speaker) =>
      speaker.kind === "existing"
        ? { id: speaker.id }
        : {
            new: {
              name: speaker.name.trim(),
              honorific: optional(speaker.honorific),
              gender: newSpeakerGender(speaker) ?? undefined,
              alias: speaker.alias
                .split(",")
                .map((a) => a.trim())
                .filter(Boolean),
            },
          },
    ),
    topic: optional(fields.topic),
    audience: fields.audience,
    livestreamUrl: optional(fields.livestreamUrl),
    notes: optional(fields.notes),
  };
}

/** Fields that passed `validateFields` as the `lecture.checkDuplicates` input. */
export function toDuplicateCheck(
  placeId: string,
  fields: LectureFields,
): Inputs["lecture"]["checkDuplicates"] {
  const { pattern, timing } = toInput(placeId, fields);
  return { placeId, pattern, timing };
}

/** "Tiap Selasa & Kamis", "Sabtu pekan ke-1 & ke-3", "Ahad, 27 Des 2026". */
export function summarizePattern(pattern: Pattern): string {
  switch (pattern.kind) {
    case "weekly":
      return `Tiap ${joinList(pattern.days.map(dayName))}`;
    case "monthly":
      return `${dayName(pattern.day)} pekan ${joinList(pattern.weeksOfMonth.map((n) => `ke-${n}`))}`;
    case "one_off":
      return formatDate(pattern.date, "short");
  }
}

/** "19:30" or "ba'da Maghrib". */
export function summarizeTiming(timing: LectureProposalInput["timing"]): string {
  return timing.kind === "fixed" ? timing.time : `ba'da ${PRAYER_LABEL[timing.prayer]}`;
}
