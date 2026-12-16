/**
 * `pnpm archive-photos:sync`: look up Wikimedia Commons references of new or changed Places,
 * then store the attribution and licence of their Archive Photos. `pnpm osm:import` runs it too.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { createDb } from "@workspace/db";
import { devDatabaseUrl, repoRoot } from "@workspace/db/dev";

import { syncArchivePhotos } from "./archive.ts";
import { commonsHttp } from "./commons.ts";

const envApi = join(repoRoot(), "apps/api/.env");
if (existsSync(envApi)) process.loadEnvFile(envApi);

const db = createDb(devDatabaseUrl());
try {
  const result = await syncArchivePhotos(db, commonsHttp(), { now: new Date() });
  console.log("[archive-photos] done:", result);
} finally {
  await db.$client.end();
}
