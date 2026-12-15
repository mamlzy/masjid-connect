import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/node-postgres/migrator";

import type { Db } from "./client.ts";

/** Absolute path, so migrations run the same from any package or test. */
export const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

export async function migrateDb(db: Db) {
  await migrate(db, { migrationsFolder });
}
