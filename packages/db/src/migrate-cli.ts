/**
 * `pnpm db:migrate`: apply pending migrations to DATABASE_URL (or this worktree's dev
 * database). The API image runs this on every start, before the server; it is
 * idempotent and needs no seed. Required in production: DATABASE_URL.
 */
import { createDb } from "./client.ts";
import { devDatabaseUrl } from "./dev/config.ts";
import { migrateDb } from "./migrate.ts";

const url = process.env.NODE_ENV === "production" ? process.env.DATABASE_URL : devDatabaseUrl();
if (!url) {
  console.error("[db] DATABASE_URL is required");
  process.exit(1);
}

const db = createDb(url);
try {
  const mulai = performance.now();
  await migrateDb(db);
  console.log(`[db] migrations applied in ${Math.round(performance.now() - mulai)} ms`);
} finally {
  await db.$client.end();
}
