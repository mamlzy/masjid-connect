import { existsSync } from "node:fs";
import { join } from "node:path";

import { createDb } from "../client.ts";
import { migrateDb } from "../migrate.ts";
import { seedSample } from "../seed.ts";
import { databaseName, devDatabaseUrl, repoRoot } from "./config.ts";
import { createDatabase, databaseExists, dropDatabase, ensurePostgres } from "./server.ts";

// The API owns DATABASE_URL; read its .env so the CLI targets the same database.
const apiEnv = join(repoRoot(), "apps/api/.env");
if (existsSync(apiEnv)) process.loadEnvFile(apiEnv);

const command = process.argv[2];
const url = devDatabaseUrl();
const name = databaseName(url);

async function setup() {
  if (!(await databaseExists(name))) {
    await createDatabase(name);
    console.log(`[db] created database ${name}`);
  }
  const db = createDb(url);
  try {
    await migrateDb(db);
    await seedSample(db);
  } finally {
    await db.$client.end();
  }
  console.log(`[db] ${name} migrated and seeded`);
}

await ensurePostgres();
switch (command) {
  case "up":
    console.log(`[db] Postgres is up. This worktree's database: ${url}`);
    break;
  case "setup":
    await setup();
    break;
  case "reset":
    await dropDatabase(name);
    console.log(`[db] dropped ${name}`);
    await setup();
    break;
  default:
    console.error("usage: cli.ts <up|setup|reset>");
    process.exit(1);
}
