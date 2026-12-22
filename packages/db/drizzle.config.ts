import { existsSync } from "node:fs";
import { join } from "node:path";

import { defineConfig } from "drizzle-kit";

import { devDatabaseUrl, repoRoot } from "./src/dev/config.ts";

// Same database as the dev CLI: the API's .env, else this worktree's own dev database.
const apiEnv = join(repoRoot(), "apps/api/.env");
if (existsSync(apiEnv)) process.loadEnvFile(apiEnv);

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  // `generate` never connects; this only matters for push/pull/studio.
  dbCredentials: { url: devDatabaseUrl() },
  extensionsFilters: ["postgis"],
});
