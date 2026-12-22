import { ORPCError } from "@orpc/server";
import type { Tx } from "@workspace/db";

import type { CorrectableKind } from "./revision.ts";
import { lockOwnProposal } from "./withdraw.ts";

/**
 * Locks the User's own Lecture or Place so they can correct it; throws unless it is theirs,
 * visible and still Proposed. Call `startNewRevision` after saving the correction.
 */
export async function lockForCorrection(
  tx: Tx,
  proposal: { kind: CorrectableKind; id: string; userId: string },
): Promise<void> {
  await lockOwnProposal(
    tx,
    proposal,
    "Data ini sudah Terverifikasi, jadi perubahannya perlu diusulkan lewat Usulan Edit",
  );
}

/** Refuses a correction or Edit Proposal that changes nothing. */
export const unchanged = () =>
  new ORPCError("BAD_REQUEST", { message: "Tidak ada yang berubah dari data sekarang" });
