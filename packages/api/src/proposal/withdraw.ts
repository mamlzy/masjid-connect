import { ORPCError } from "@orpc/server";
import { editProposals, exceptions, lectures, lectureSpeakers, type Tx } from "@workspace/db";
import { and, desc, eq, sql } from "drizzle-orm";

import { CONFIRMATION_TARGETS, type TargetKind } from "../confirmation/target.ts";
import { setStatus } from "../confirmation/verification.ts";
import { speakerIdsInChanges, withdrawUnusedSpeakers } from "../speaker/unused.ts";
import { KEPT_LECTURE, VISIBLE_LECTURE } from "../visibility.ts";

/**
 * Locks a Proposal that its proposer wants to withdraw or correct, until the transaction ends.
 * Only the proposer may (not even an Admin), and only while it is Proposed and visible; otherwise this
 * throws. `alreadyVerified` is the message for data that is Verified by now.
 */
export async function lockOwnProposal(
  tx: Tx,
  { kind, id, userId }: { kind: TargetKind; id: string; userId: string },
  alreadyVerified: string,
): Promise<{ id: string; proposerId: string }> {
  const [target] = await CONFIRMATION_TARGETS[kind].load(tx, [id], true);
  if (!target) {
    throw new ORPCError("NOT_FOUND", {
      message: "Usulan tidak ditemukan atau sudah tidak ditampilkan",
    });
  }
  if (target.proposerId !== userId) {
    throw new ORPCError("FORBIDDEN", { message: "Ini bukan Usulanmu" });
  }
  if (target.status !== "proposed") throw new ORPCError("CONFLICT", { message: alreadyVerified });
  return { id: target.id, proposerId: userId };
}

/**
 * Withdraws the User's own Proposal while it is still Proposed. The row stays, so it still
 * counts towards the daily quota, but Withdrawn is not Rejected: it never counts towards the
 * On Hold rule. The User's new Speakers that it leaves unused are withdrawn too.
 */
export async function withdrawProposal(
  tx: Tx,
  proposal: { kind: TargetKind; id: string; userId: string },
): Promise<void> {
  const target = await lockOwnProposal(
    tx,
    proposal,
    "Data ini sudah Terverifikasi, jadi tidak bisa ditarik lagi",
  );
  if (proposal.kind === "place") await requireNoLecture(tx, target.id);
  await setStatus(tx, proposal.kind, target, "withdrawn");
  await withdrawUnusedSpeakers(
    tx,
    proposal.userId,
    await SPEAKERS_OF[proposal.kind](tx, target.id),
  );
}

/** The Speakers a Proposal of each kind uses. */
const SPEAKERS_OF: Record<TargetKind, (tx: Tx, id: string) => Promise<string[]>> = {
  /** Including substitutes on its Exceptions, which disappear with the Lecture. */
  async lecture(tx, id) {
    const regular = await tx
      .select({ id: lectureSpeakers.speakerId })
      .from(lectureSpeakers)
      .where(eq(lectureSpeakers.lectureId, id));
    const substitutes = await tx
      .select({ ids: exceptions.speakerIds })
      .from(exceptions)
      .where(eq(exceptions.lectureId, id));
    return [...regular.map((r) => r.id), ...substitutes.flatMap((r) => r.ids ?? [])];
  },
  async place() {
    return [];
  },
  async exception(tx, id) {
    const [row] = await tx
      .select({ ids: exceptions.speakerIds })
      .from(exceptions)
      .where(eq(exceptions.id, id));
    return row?.ids ?? [];
  },
  async edit_proposal(tx, id) {
    const [row] = await tx
      .select({ changes: editProposals.changes })
      .from(editProposals)
      .where(eq(editProposals.id, id));
    return row ? speakerIdsInChanges(row.changes) : [];
  },
};

/**
 * A Place with Lectures cannot be withdrawn. A Lecture hidden because its proposer is On Hold
 * counts too, but the message does not say more about it. `lecture.propose` locks the Place, so
 * no Lecture can be added after this check.
 */
async function requireNoLecture(tx: Tx, placeId: string): Promise<void> {
  const [lecture] = await tx
    .select({ visible: sql<boolean>`${VISIBLE_LECTURE}` })
    .from(lectures)
    .where(and(eq(lectures.placeId, placeId), KEPT_LECTURE))
    .orderBy(desc(sql`${VISIBLE_LECTURE}`))
    .limit(1);
  if (!lecture) return;
  throw new ORPCError("CONFLICT", {
    message: lecture.visible
      ? "Tempat ini masih punya kajian, jadi tidak bisa ditarik"
      : "Tempat ini masih dipakai kajian yang sedang tidak ditampilkan, jadi tidak bisa ditarik",
  });
}
