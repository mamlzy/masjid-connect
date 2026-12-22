import {
  lectures,
  lectureSpeakers,
  speakers,
  exceptions,
  places,
  editProposals,
  type Db,
  type Tx,
} from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";

import { applyEditProposal } from "../edit-proposal/apply.ts";
import { VISIBLE_EDIT_PROPOSAL } from "../edit-proposal/visibility.ts";
import { announceException } from "../exception/announce.ts";
import { announceNewLecture } from "../notification/new-lecture.ts";
import {
  VISIBLE_LECTURE_AND_PLACE,
  VISIBLE_PLACE,
  VISIBLE_EXCEPTION,
  visibilityStatus,
  type PublicStatus,
} from "../visibility.ts";

export type ProposalStatus = "proposed" | "verified" | "rejected" | "withdrawn";

export interface TargetRow {
  id: string;
  /** Only visible rows are loaded, so nothing else is possible. */
  status: PublicStatus;
  proposerId: string | null;
}

/**
 * One kind of data that can receive Confirmations. A ticket that adds a Proposal kind
 * (Edit Proposal, etc.) only needs to add one entry to `CONFIRMATION_TARGETS`.
 */
export interface ConfirmationTarget {
  /**
   * The publicly visible rows among `ids`. With `key`, the rows are locked (FOR UPDATE)
   * until the transaction ends, so Confirmation counts cannot race.
   */
  load(db: Db | Tx, ids: string[], key?: boolean): Promise<TargetRow[]>;
  /** Saves the new status. Side effects (Speakers, On Hold) are handled by `setStatus`. */
  saveStatus(tx: Tx, id: string, status: ProposalStatus): Promise<void>;
  /** Side effects specific to this kind when it becomes Verified. */
  afterVerified?(tx: Tx, id: string): Promise<void>;
}

const column = <
  T extends typeof lectures | typeof places | typeof exceptions | typeof editProposals,
>(
  t: T,
) => ({
  id: t.id,
  status: t.status,
  proposerId: t.proposerId,
});

const proposalStatus = (rows: { id: string; status: string; proposerId: string | null }[]) =>
  rows.map((r) => ({ ...r, status: visibilityStatus(r.status) }));

/** Kinds that can be confirmed so far. "speaker" is in the DB enum but not here yet. */
export const TARGET_KINDS = ["lecture", "place", "exception", "edit_proposal"] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];

export const CONFIRMATION_TARGETS: Record<TargetKind, ConfirmationTarget> = {
  lecture: {
    async load(db, ids, key) {
      const q = db
        .select(column(lectures))
        .from(lectures)
        .innerJoin(places, eq(lectures.placeId, places.id))
        .where(and(inArray(lectures.id, ids), VISIBLE_LECTURE_AND_PLACE));
      return proposalStatus(key ? await q.for("update", { of: lectures }) : await q);
    },
    async saveStatus(tx, id, status) {
      await tx.update(lectures).set({ status }).where(eq(lectures.id, id));
    },
    /**
     * Speakers become Verified as soon as one of their Lectures is Verified, and their
     * followers only get the "Kajian baru" notice now (not while it is Proposed).
     */
    async afterVerified(tx, id) {
      await tx
        .update(speakers)
        .set({ status: "verified" })
        .where(
          and(
            eq(speakers.status, "proposed"),
            inArray(
              speakers.id,
              tx
                .select({ id: lectureSpeakers.speakerId })
                .from(lectureSpeakers)
                .where(eq(lectureSpeakers.lectureId, id)),
            ),
          ),
        );
      await announceNewLecture(tx, id);
    },
  },
  place: {
    async load(db, ids, key) {
      const q = db
        .select(column(places))
        .from(places)
        .where(and(inArray(places.id, ids), VISIBLE_PLACE));
      return proposalStatus(key ? await q.for("update") : await q);
    },
    async saveStatus(tx, id, status) {
      await tx.update(places).set({ status }).where(eq(places.id, id));
    },
  },
  exception: {
    async load(db, ids, key) {
      const q = db
        .select(column(exceptions))
        .from(exceptions)
        .innerJoin(lectures, eq(exceptions.lectureId, lectures.id))
        .innerJoin(places, eq(lectures.placeId, places.id))
        .where(and(inArray(exceptions.id, ids), VISIBLE_EXCEPTION, VISIBLE_LECTURE_AND_PLACE));
      return proposalStatus(key ? await q.for("update", { of: exceptions }) : await q);
    },
    async saveStatus(tx, id, status) {
      await tx.update(exceptions).set({ status }).where(eq(exceptions.id, id));
    },
    /** Push hook for #22: an Exception becomes Verified (through Confirmation or an Admin). */
    async afterVerified(tx, id) {
      await announceException(tx, { kind: "verified", exceptionId: id });
    },
  },
  edit_proposal: {
    async load(db, ids, key) {
      const q = db
        .select(column(editProposals))
        .from(editProposals)
        .where(and(inArray(editProposals.id, ids), VISIBLE_EDIT_PROPOSAL));
      return proposalStatus(key ? await q.for("update") : await q);
    },
    async saveStatus(tx, id, status) {
      await tx.update(editProposals).set({ status }).where(eq(editProposals.id, id));
    },
    /** The old data applies until this point: the edit is applied to its Lecture or Place. */
    async afterVerified(tx, id) {
      await applyEditProposal(tx, id);
    },
  },
};

/** Tables holding Proposals (with `status` and `proposerId`). */
export type ProposalSource =
  | typeof lectures
  | typeof places
  | typeof exceptions
  | typeof speakers
  | typeof editProposals;

/**
 * Proposal tables that can be Rejected, for the On Hold rule (≥3 Rejected Proposals) and the
 * proposer history in the Admin queue.
 */
export const REJECTED_SOURCES: ProposalSource[] = [
  lectures,
  places,
  exceptions,
  speakers,
  editProposals,
];
