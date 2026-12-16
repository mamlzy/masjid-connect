import { speakerFollows, placeFollows, type Db, type Tx } from "@workspace/db";
import { inArray } from "drizzle-orm";

/** Id Pengguna yang mengikuti salah satu Tempat atau Pemateri ini, tanpa duplikat. */
export async function followersOf(
  db: Db | Tx,
  { places = [], speakers = [] }: { places?: string[]; speakers?: string[] },
): Promise<string[]> {
  const ids = new Set<string>();
  if (places.length) {
    for (const r of await db
      .select({ id: placeFollows.userId })
      .from(placeFollows)
      .where(inArray(placeFollows.placeId, places))) {
      ids.add(r.id);
    }
  }
  if (speakers.length) {
    for (const r of await db
      .select({ id: speakerFollows.userId })
      .from(speakerFollows)
      .where(inArray(speakerFollows.speakerId, speakers))) {
      ids.add(r.id);
    }
  }
  return [...ids].toSorted();
}
