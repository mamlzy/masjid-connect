import { lectureQueue } from "./antrean-kajian.ts";
import { speakerQueue } from "./antrean-pemateri.ts";
import { exceptionQueue } from "./antrean-perubahan.ts";
import { placeQueue } from "./antrean-tempat.ts";
import { editProposalQueue } from "./antrean-usulan-edit.ts";
import type { QueueKind } from "./item.ts";

/**
 * Semua jenis Usulan yang punya antrean di panel Admin (bentuknya di item.ts).
 * Urutan di sini = urutan tab. #11 (Tempat), #12 (Perubahan), #13 (Usulan Edit) cukup
 * menambah satu entri.
 */
export const QUEUE = {
  lecture: lectureQueue,
  place: placeQueue,
  speaker: speakerQueue,
  exception: exceptionQueue,
  edit_proposal: editProposalQueue,
} satisfies Record<string, QueueKind>;

export type QueueKindId = keyof typeof QUEUE;
export const QUEUE_KINDS = Object.keys(QUEUE) as [QueueKindId, ...QueueKindId[]];
