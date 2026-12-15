import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Local Postgres layout: ONE shared Docker server (docker-compose.yml, project
 * "masjid-connect") for every worktree, and one database per worktree (dev) or
 * per test run/file (test). Nothing here is used in production.
 */
export const DEFAULT_PG_PORT = 54329;

/** Root of the worktree that contains this file (the dir with pnpm-workspace.yaml). */
export function repoRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(dir, "pnpm-workspace.yaml"))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error("pnpm-workspace.yaml not found above packages/db");
    dir = parent;
  }
  return dir;
}

/** Connection to the server's maintenance DB, used to create/drop databases. */
export function adminUrl(): string {
  if (process.env.MC_PG_ADMIN_URL) return process.env.MC_PG_ADMIN_URL;
  const port = process.env.MC_PG_PORT ?? String(DEFAULT_PG_PORT);
  return `postgres://mc:mc@localhost:${port}/postgres`;
}

/** True when we manage the server with docker compose (no external server given). */
export function usesDockerServer(): boolean {
  return !process.env.MC_PG_ADMIN_URL;
}

export function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

export function databaseName(url: string): string {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

/** `mc_dev_<worktree dir>_<hash of its path>`: stable per worktree, unique across worktrees. */
export function devDatabaseName(root = repoRoot()): string {
  const slug = basename(root)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(-24);
  const hash = createHash("sha1").update(root).digest("hex").slice(0, 6);
  return `mc_dev_${slug}_${hash}`;
}

/** DATABASE_URL if set, else this worktree's own database on the shared server. */
export function devDatabaseUrl(): string {
  return process.env.DATABASE_URL ?? withDatabase(adminUrl(), devDatabaseName());
}
