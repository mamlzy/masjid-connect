import { lectures, type Tx } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";

import { announceDiscontinued, readSchedule } from "../notification/schedule-change.ts";

/**
 * Marks a Proposed or Verified Lecture as Discontinued and announces it to followers, except to
 * `byUserId` (the Edit Proposal's proposer, or the Admin who did it directly). Returns false if
 * there is no such Lecture, or it is already Rejected or Discontinued.
 */
export async function discontinueLecture(
  tx: Tx,
  lectureId: string,
  byUserId: string | null,
): Promise<boolean> {
  const [lecture] = await tx
    .select({ id: lectures.id })
    .from(lectures)
    .where(and(eq(lectures.id, lectureId), inArray(lectures.status, ["proposed", "verified"])))
    .for("update");
  if (!lecture) return false;
  const before = await readSchedule(tx, lectureId);
  await tx.update(lectures).set({ status: "discontinued" }).where(eq(lectures.id, lectureId));
  if (before) await announceDiscontinued(tx, before, byUserId);
  return true;
}
