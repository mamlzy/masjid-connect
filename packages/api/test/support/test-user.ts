import { users as penggunaTable, type Db } from "@workspace/db";

import type { Pengguna } from "../../src/context.ts";

/**
 * Make sure a fake session's Pengguna also exists as a row, so FKs to `pengguna.id`
 * hold and procedures can read the profile. Idempotent; the first call wins.
 */
export async function createTestUser(db: Db, pengguna: Pengguna): Promise<void> {
  await db
    .insert(penggunaTable)
    .values({
      id: pengguna.id,
      name: pengguna.namaTampilan ?? "Pengguna Contoh",
      email: pengguna.email,
      image: "https://lh3.googleusercontent.com/a/foto-rahasia",
      displayName: pengguna.namaTampilan ?? "Pengguna",
      onHold: pengguna.ditahan,
      createdAt: pengguna.dibuatPada,
      updatedAt: pengguna.dibuatPada,
    })
    .onConflictDoNothing();
}
