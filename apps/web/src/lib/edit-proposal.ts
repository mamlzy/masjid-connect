import { INITIAL_FIELDS, toInput, type LectureFields } from "@/lib/lecture-proposal";
import type { Inputs, Outputs } from "@/lib/orpc";

export type EditProposalSummary = Outputs["editProposal"]["list"][number];
type CurrentLecture = Outputs["share"]["lecture"]["lecture"];

/** Lecture form fields prefilled with the Lecture's current data, for an Edit Proposal or a correction. */
export function fieldsFromLecture(lecture: CurrentLecture): LectureFields {
  const { pattern, timing } = lecture;
  return {
    ...INITIAL_FIELDS,
    title: lecture.title,
    patternKind: pattern.kind,
    weeklyDays: pattern.kind === "weekly" ? pattern.days : [],
    monthlyDay: pattern.kind === "monthly" ? pattern.day : null,
    weeksOfMonth: pattern.kind === "monthly" ? pattern.weeksOfMonth : [],
    date: pattern.kind === "one_off" ? pattern.date : "",
    timingKind: timing.kind,
    time: timing.kind === "fixed" ? timing.time : "",
    prayer: timing.kind === "after_prayer" ? timing.prayer : null,
    speakers: lecture.speakers.map((speaker) => ({
      kind: "existing",
      id: speaker.id,
      name: speaker.name,
      honorific: speaker.honorific,
      gender: speaker.gender,
    })),
    topic: lecture.topic ?? "",
    audience: lecture.audience,
    livestreamUrl: lecture.livestreamUrl ?? "",
    notes: lecture.notes ?? "",
  };
}

/**
 * Validated fields as the `editProposal.proposeLecture` input. Every column is sent; the
 * server stores only what differs from the current data. An empty topic,
 * live link or notes means removed.
 */
export function toEditInput(
  lectureId: string,
  fields: LectureFields,
): Inputs["editProposal"]["proposeLecture"] {
  const { title, pattern, timing, speakers, audience } = toInput("", fields);
  return {
    lectureId,
    title,
    pattern,
    timing,
    speakers,
    audience,
    topic: fields.topic.trim(),
    livestreamUrl: fields.livestreamUrl.trim(),
    notes: fields.notes.trim(),
  };
}

/** Validated fields as the `lecture.updateProposed` input; an empty optional field is cleared. */
export function toCorrectionInput(
  id: string,
  fields: LectureFields,
): Inputs["lecture"]["updateProposed"] {
  const { placeId: _, ...input } = toInput("", fields);
  return { ...input, id };
}
