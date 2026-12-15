import type { Db } from "./client.ts";
import { TEMPAT_CONTOH } from "./contoh.ts";
import { tempat } from "./schema/index.ts";

/** Idempotent: menanam data contoh untuk pengembangan lokal. */
export async function seedContoh(db: Db) {
  await db.insert(tempat).values(TEMPAT_CONTOH).onConflictDoNothing();
}
