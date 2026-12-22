import { lectures, type Tx } from "@workspace/db";
import { and, eq } from "drizzle-orm";

import { announceDiscontinued, readSchedule } from "../notification/schedule-change.ts";
import { KEPT_LECTURE } from "../visibility.ts";

/**
 * Marks a Proposed or Verified Lecture as Discontinued and announces it to followers, except to
 * `byUserId` (the Edit Proposal's proposer, or the Admin who did it directly). Returns false if
 * there is no such Lecture, or it is no longer public (Rejected, Withdrawn, Discontinued).
 */
export async function discontinueLecture(
  tx: Tx,
  lectureId: string,
  byUserId: string | null,
): Promise<boolean> {
  const [lecture] = await tx
    .select({ id: lectures.id })
    .from(lectures)
    .where(and(eq(lectures.id, lectureId), KEPT_LECTURE))
    .for("update");
  if (!lecture) return false;
  const before = await readSchedule(tx, lectureId);
  await tx.update(lectures).set({ status: "discontinued" }).where(eq(lectures.id, lectureId));
  if (before) await announceDiscontinued(tx, before, byUserId);
  return true;
}
