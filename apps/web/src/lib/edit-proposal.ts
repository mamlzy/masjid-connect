import { INITIAL_FIELDS, toInput, type LectureFields } from "@/lib/lecture-proposal";
import type { Inputs, Outputs } from "@/lib/orpc";

export type EditProposalSummary = Outputs["editProposal"]["list"][number];
type CurrentLecture = Outputs["share"]["lecture"]["lecture"];

/** Lecture form fields prefilled with the Lecture's current data, for an Edit Proposal. */
export function fieldsFromLecture(k: CurrentLecture): LectureFields {
  const { pattern, timing } = k;
  return {
    ...INITIAL_FIELDS,
    title: k.title,
    patternKind: pattern.kind,
    weeklyDays: pattern.kind === "weekly" ? pattern.days : [],
    monthlyDay: pattern.kind === "monthly" ? pattern.day : null,
    weeksOfMonth: pattern.kind === "monthly" ? pattern.weeksOfMonth : [],
    date: pattern.kind === "one_off" ? pattern.date : "",
    timingKind: timing.kind,
    time: timing.kind === "fixed" ? timing.time : "",
    prayer: timing.kind === "after_prayer" ? timing.prayer : null,
    speakers: k.speakers.map((p) => ({
      kind: "existing",
      id: p.id,
      name: p.name,
      honorific: p.honorific,
      gender: p.gender,
    })),
    topic: k.topic ?? "",
    audience: k.audience,
  };
}

/**
 * Validated fields as the `editProposal.proposeLecture` input. Every column is sent; the
 * server stores only what differs from the current data. An empty topic means removed.
 */
export function toEditInput(
  lectureId: string,
  fields: LectureFields,
): Inputs["editProposal"]["proposeLecture"] {
  const { title, pattern, timing, speakers, audience } = toInput("", fields);
  return { lectureId, title, pattern, timing, speakers, audience, topic: fields.topic.trim() };
}
