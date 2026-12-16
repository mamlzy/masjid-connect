import { speakers, type Db, type Tx } from "@workspace/db";
import { and, eq } from "drizzle-orm";

import { VISIBLE_SPEAKER, VISIBLE_OR_MERGED_SPEAKER } from "../visibility.ts";

/**
 * Id Pemateri yang tampil untuk `id`: dirinya sendiri, atau tujuan penggabungan bila Admin
 * sudah menggabungkannya. Null bila tidak ada atau tidak tampil. Link lama dan Ikuti ke
 * Pemateri yang sudah digabung tetap sampai ke Pemateri yang benar.
 */
export async function speakerTarget(db: Db | Tx, id: string): Promise<string | null> {
  const [row] = await db
    .select({ id: speakers.id, mergedIntoId: speakers.mergedIntoId })
    .from(speakers)
    .where(and(eq(speakers.id, id), VISIBLE_OR_MERGED_SPEAKER));
  if (!row?.mergedIntoId) return row?.id ?? null;
  // Penggabungan tidak berantai: `digabungKe` selalu menunjuk Pemateri yang belum digabung.
  const [target] = await db
    .select({ id: speakers.id })
    .from(speakers)
    .where(and(eq(speakers.id, row.mergedIntoId), VISIBLE_SPEAKER));
  return target?.id ?? null;
}
