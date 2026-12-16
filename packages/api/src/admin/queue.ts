import { editProposalQueue } from "./edit-proposal-queue.ts";
import { exceptionQueue } from "./exception-queue.ts";
import type { QueueKind } from "./item.ts";
import { lectureQueue } from "./lecture-queue.ts";
import { placeQueue } from "./place-queue.ts";
import { speakerQueue } from "./speaker-queue.ts";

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
