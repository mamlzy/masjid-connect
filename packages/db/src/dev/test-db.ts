import { randomBytes } from "node:crypto";

import { sql } from "drizzle-orm";

import { createDb, type Db } from "../client.ts";
import { migrateDb } from "../migrate.ts";
import { adminUrl, withDatabase } from "./config.ts";
import { createDatabase, dropDatabase, ensurePostgres, listDatabases } from "./server.ts";

/**
 * Test databases on the shared server:
 *   mc_test_<pid>_<rand>        migrated template, one per test run (vitest globalSetup)
 *   mc_test_<pid>_<rand>_<rand> clean clone of it, one per test file / suite
 * Names carry the owning process id, so a run can clean up databases left behind
 * by runs that crashed, without touching runs still going in other worktrees.
 */
const PREFIX = "mc_test_";

const rand = () => randomBytes(3).toString("hex");

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

async function dropOrphans(): Promise<void> {
  for (const name of await listDatabases(PREFIX)) {
    const pid = Number(name.slice(PREFIX.length).split("_")[0]);
    if (Number.isInteger(pid) && pid !== process.pid && !isAlive(pid)) await dropDatabase(name);
  }
}

/** Create and migrate this run's template database. Returns its name. */
export async function createTestTemplate(): Promise<string> {
  await ensurePostgres();
  await dropOrphans();
  const name = `${PREFIX}${process.pid}_${rand()}`;
  await createDatabase(name);
  const db = createDb(withDatabase(adminUrl(), name));
  try {
    await migrateDb(db);
  } finally {
    // A template must have no open connections when it is cloned.
    await db.$client.end();
  }
  return name;
}

/** Drop the template and any clones of it that are still around. */
export async function dropTestTemplate(template: string): Promise<void> {
  for (const name of await listDatabases(template)) await dropDatabase(name);
}

export interface TestDatabase {
  name: string;
  url: string;
  db: Db;
  /** Close the pool and drop the database. */
  dispose(): Promise<void>;
}

/** A fresh, migrated, empty database cloned from the run's template. */
export async function createTestDatabase(template: string): Promise<TestDatabase> {
  const name = `${template}_${rand()}`;
  await createDatabase(name, template);
  const url = withDatabase(adminUrl(), name);
  const db = createDb(url);
  return {
    name,
    url,
    db,
    async dispose() {
      await db.$client.end();
      await dropDatabase(name);
    },
  };
}

/** Empty every app table (keeps PostGIS's spatial_ref_sys and Drizzle's migration log). */
export async function truncateAll(db: Db): Promise<void> {
  await db.execute(sql`
    DO $$ DECLARE t text; BEGIN
      SELECT string_agg(format('%I.%I', schemaname, tablename), ', ') INTO t
      FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'spatial_ref_sys';
      IF t IS NOT NULL THEN EXECUTE 'TRUNCATE ' || t || ' RESTART IDENTITY CASCADE'; END IF;
    END $$`);
}
