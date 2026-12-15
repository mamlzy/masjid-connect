import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { Client } from "pg";

import { adminUrl, repoRoot, usesDockerServer } from "./config.ts";

async function canConnect(url: string): Promise<boolean> {
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 2000 });
  try {
    await client.connect();
    await client.query("select 1");
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

/** Make sure the shared Postgres is reachable, starting the Docker service if needed. */
export async function ensurePostgres(): Promise<void> {
  const url = adminUrl();
  if (await canConnect(url)) return;
  if (!usesDockerServer()) {
    throw new Error(`Postgres at MC_PG_ADMIN_URL is not reachable: ${url}`);
  }
  execFileSync(
    "docker",
    ["compose", "-f", join(repoRoot(), "docker-compose.yml"), "up", "-d", "--wait", "postgres"],
    { stdio: "inherit" },
  );
  // The image restarts Postgres once after init; wait until it accepts queries.
  for (let i = 0; i < 60; i++) {
    if (await canConnect(url)) return;
    await sleep(500);
  }
  throw new Error(`Postgres did not become reachable at ${url}`);
}

export async function withAdmin<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: adminUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

export async function databaseExists(name: string): Promise<boolean> {
  return withAdmin(async (c) => {
    const r = await c.query("select 1 from pg_database where datname = $1", [name]);
    return r.rowCount === 1;
  });
}

/** CREATE DATABASE, optionally cloned from a template (retries while the template is busy). */
export async function createDatabase(name: string, template = "template0"): Promise<void> {
  await withAdmin(async (c) => {
    for (let attempt = 0; ; attempt++) {
      try {
        await c.query(`CREATE DATABASE ${ident(name)} TEMPLATE ${ident(template)}`);
        return;
      } catch (error) {
        const busy = String((error as Error).message).includes("being accessed by other users");
        if (!busy || attempt >= 20) throw error;
        await sleep(100 + Math.random() * 200);
      }
    }
  });
}

export async function dropDatabase(name: string): Promise<void> {
  await withAdmin((c) => c.query(`DROP DATABASE IF EXISTS ${ident(name)} WITH (FORCE)`));
}

export async function listDatabases(prefix: string): Promise<string[]> {
  return withAdmin(async (c) => {
    const r = await c.query<{ datname: string }>(
      "select datname from pg_database where starts_with(datname, $1)",
      [prefix],
    );
    return r.rows.map((row) => row.datname);
  });
}
