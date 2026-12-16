import { speakers, type Db, type Tx } from "@workspace/db";
import { and, eq } from "drizzle-orm";

import { VISIBLE_SPEAKER, VISIBLE_OR_MERGED_SPEAKER } from "../visibility.ts";

/**
 * The visible Speaker id for `id`: itself, or the merge target if an Admin has merged it.
 * Null if missing or not visible. Old links and Follows to a merged Speaker still reach the
 * right Speaker.
 */
export async function speakerTarget(db: Db | Tx, id: string): Promise<string | null> {
  const [row] = await db
    .select({ id: speakers.id, mergedIntoId: speakers.mergedIntoId })
    .from(speakers)
    .where(and(eq(speakers.id, id), VISIBLE_OR_MERGED_SPEAKER));
  if (!row?.mergedIntoId) return row?.id ?? null;
  // Merges do not chain: `mergedIntoId` always points to a Speaker that is not merged.
  const [target] = await db
    .select({ id: speakers.id })
    .from(speakers)
    .where(and(eq(speakers.id, row.mergedIntoId), VISIBLE_SPEAKER));
  return target?.id ?? null;
}
