import { INITIAL_FIELDS, toInput, type LectureFields } from "@/lib/lecture-proposal";
import type { Inputs, Outputs } from "@/lib/orpc";

export type EditProposalSummary = Outputs["editProposal"]["list"][number];
type CurrentLecture = Outputs["share"]["lecture"]["lecture"];

/** Isian form Kajian yang sudah terisi data Kajian saat ini, untuk Usulan Edit. */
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
 * Isian yang sudah lolos validasi menjadi input `usulanEdit.usulkanKajian`. Semua kolom
 * dikirim; server hanya menyimpan yang berbeda dari data sekarang. Tema kosong = dihapus.
 */
export function toEditInput(
  lectureId: string,
  fields: LectureFields,
): Inputs["editProposal"]["proposeLecture"] {
  const { title, pattern, timing, speakers, audience } = toInput("", fields);
  return { lectureId, title, pattern, timing, speakers, audience, topic: fields.topic.trim() };
}
