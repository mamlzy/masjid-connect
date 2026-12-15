import { pengguna as penggunaTable, type Db } from "@workspace/db";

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
      nama: pengguna.namaTampilan ?? "Pengguna Contoh",
      email: pengguna.email,
      fotoGoogle: "https://lh3.googleusercontent.com/a/foto-rahasia",
      namaTampilan: pengguna.namaTampilan ?? "Pengguna",
      ditahan: pengguna.ditahan,
      dibuatPada: pengguna.dibuatPada,
      diubahPada: pengguna.dibuatPada,
    })
    .onConflictDoNothing();
}
