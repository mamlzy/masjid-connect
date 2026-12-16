import { users as penggunaTable, type Db } from "@workspace/db";

import type { User } from "../../src/context.ts";

/**
 * Make sure a fake session's Pengguna also exists as a row, so FKs to `pengguna.id`
 * hold and procedures can read the profile. Idempotent; the first call wins.
 */
export async function createTestUser(db: Db, user: User): Promise<void> {
  await db
    .insert(penggunaTable)
    .values({
      id: user.id,
      name: user.displayName ?? "Pengguna Contoh",
      email: user.email,
      image: "https://lh3.googleusercontent.com/a/foto-rahasia",
      displayName: user.displayName ?? "Pengguna",
      onHold: user.onHold,
      createdAt: user.createdAt,
      updatedAt: user.createdAt,
    })
    .onConflictDoNothing();
}
