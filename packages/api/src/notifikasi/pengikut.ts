import { ikutiPemateri, ikutiTempat, type Db } from "@workspace/db";
import { inArray } from "drizzle-orm";

import type { Tx } from "../konfirmasi/target.ts";

/** Id Pengguna yang mengikuti salah satu Tempat atau Pemateri ini, tanpa duplikat. */
export async function pengikutDari(
  db: Db | Tx,
  { tempat = [], pemateri = [] }: { tempat?: string[]; pemateri?: string[] },
): Promise<string[]> {
  const ids = new Set<string>();
  if (tempat.length) {
    for (const r of await db
      .select({ id: ikutiTempat.penggunaId })
      .from(ikutiTempat)
      .where(inArray(ikutiTempat.tempatId, tempat))) {
      ids.add(r.id);
    }
  }
  if (pemateri.length) {
    for (const r of await db
      .select({ id: ikutiPemateri.penggunaId })
      .from(ikutiPemateri)
      .where(inArray(ikutiPemateri.pemateriId, pemateri))) {
      ids.add(r.id);
    }
  }
  return [...ids].toSorted();
}
