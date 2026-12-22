import type { Tx } from "@workspace/db";

import type { TargetKind } from "../confirmation/target.ts";
import { setStatus } from "../confirmation/verification.ts";
import { isAdmin, type User } from "../context.ts";

/**
 * Moves an entry its Admin just saved as Proposed to Verified, with every side effect of
 * `setStatus`; a User's entry is left Proposed. Call last, inside the transaction that saves
 * the entry. Returns whether the entry is now Verified.
 */
export async function verifyAdminEntry(
  tx: Tx,
  user: User,
  kind: TargetKind,
  id: string,
): Promise<boolean> {
  if (!isAdmin(user)) return false;
  await setStatus(tx, kind, { id, proposerId: user.id }, "verified", { tellProposer: false });
  return true;
}
