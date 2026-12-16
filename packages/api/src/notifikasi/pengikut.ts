import { speakerFollows, placeFollows, type Db, type Tx } from "@workspace/db";
import { inArray } from "drizzle-orm";

/** Id Pengguna yang mengikuti salah satu Tempat atau Pemateri ini, tanpa duplikat. */
export async function pengikutDari(
  db: Db | Tx,
  { tempat = [], pemateri = [] }: { tempat?: string[]; pemateri?: string[] },
): Promise<string[]> {
  const ids = new Set<string>();
  if (tempat.length) {
    for (const r of await db
      .select({ id: placeFollows.userId })
      .from(placeFollows)
      .where(inArray(placeFollows.placeId, tempat))) {
      ids.add(r.id);
    }
  }
  if (pemateri.length) {
    for (const r of await db
      .select({ id: speakerFollows.userId })
      .from(speakerFollows)
      .where(inArray(speakerFollows.speakerId, pemateri))) {
      ids.add(r.id);
    }
  }
  return [...ids].toSorted();
}
