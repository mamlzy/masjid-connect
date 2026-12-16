import { editProposalQueue } from "./edit-proposal-queue.ts";
import { exceptionQueue } from "./exception-queue.ts";
import type { QueueKind } from "./item.ts";
import { lectureQueue } from "./lecture-queue.ts";
import { placeQueue } from "./place-queue.ts";
import { speakerQueue } from "./speaker-queue.ts";

/**
 * Every Proposal kind with a queue in the Admin panel (its shape is in item.ts).
 * The order here is the tab order. #11 (Place), #12 (Exception), #13 (Edit Proposal) each
 * just add one entry.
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
