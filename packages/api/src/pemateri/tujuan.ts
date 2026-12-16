import { speakers, type Db, type Tx } from "@workspace/db";
import { and, eq } from "drizzle-orm";

import { PEMATERI_TAMPIL, PEMATERI_TAMPIL_ATAU_DIGABUNG } from "../tampil.ts";

/**
 * Id Pemateri yang tampil untuk `id`: dirinya sendiri, atau tujuan penggabungan bila Admin
 * sudah menggabungkannya. Null bila tidak ada atau tidak tampil. Link lama dan Ikuti ke
 * Pemateri yang sudah digabung tetap sampai ke Pemateri yang benar.
 */
export async function tujuanPemateri(db: Db | Tx, id: string): Promise<string | null> {
  const [row] = await db
    .select({ id: speakers.id, digabungKe: speakers.mergedIntoId })
    .from(speakers)
    .where(and(eq(speakers.id, id), PEMATERI_TAMPIL_ATAU_DIGABUNG));
  if (!row?.digabungKe) return row?.id ?? null;
  // Penggabungan tidak berantai: `digabungKe` selalu menunjuk Pemateri yang belum digabung.
  const [tujuan] = await db
    .select({ id: speakers.id })
    .from(speakers)
    .where(and(eq(speakers.id, row.digabungKe), PEMATERI_TAMPIL));
  return tujuan?.id ?? null;
}
