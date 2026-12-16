import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { needsMonthlyImport } from "@workspace/api";
import type { Db } from "@workspace/db";

import { withSingleLock, LOCK_KEY } from "./single-lock.ts";

export interface MonthlyImportDeps {
  db: Db;
  now: () => Date;
  /** Runs the full import (download, osmium, upsert, Archive Photos). Rejects on failure. */
  runImport: () => Promise<void>;
}

/** In-memory state of one API process: when it last started an import. */
export interface MonthlyImportStatus {
  lastAttempt: Date | null;
}

/**
 * One check of the monthly OSM import (`needsMonthlyImport`: 1st of the month 02:00 WIB,
 * and right away on an empty database). Runs it under an advisory lock, so only one API
 * process imports even during a rolling deploy.
 */
export async function checkMonthlyImport(
  deps: MonthlyImportDeps,
  status: MonthlyImportStatus,
): Promise<void> {
  await withSingleLock(deps.db.$client, LOCK_KEY.osmMonthlyImport, async () => {
    const now = deps.now();
    const needed = await needsMonthlyImport(deps.db, {
      now,
      lastAttempt: status.lastAttempt,
    });
    if (!needed) return;
    status.lastAttempt = now;
    console.log("[osm-import] starting monthly OSM import");
    try {
      await deps.runImport();
      console.log("[osm-import] monthly OSM import finished");
    } catch (error) {
      console.error(
        "[osm-import] monthly OSM import failed; retrying in 6 hours at the earliest",
        error,
      );
    }
  });
}

/** Checks every `checkMs` (default 15 min). Checks never overlap in one process. */
export function startMonthlyImport(deps: MonthlyImportDeps, checkMs = 15 * 60_000): () => void {
  const status: MonthlyImportStatus = { lastAttempt: null };
  let running = false;
  const check = async () => {
    if (running) return;
    running = true;
    try {
      await checkMonthlyImport(deps, status);
    } catch (error) {
      console.error("[osm-import] schedule check failed", error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void check(), checkMs);
  void check();
  return () => clearInterval(timer);
}

// The same CLI as `pnpm osm:import`, run in a child process so its memory (~400 MB at peak)
// is returned when it ends. tsx is resolved from this package (apps/api).
const IMPORT_CLI = createRequire(import.meta.url).resolve("@workspace/api/osm/cli");
const FOLDER_API = fileURLToPath(new URL("..", import.meta.url));

/** Full Indonesia import with a fresh download (the cached extract would be stale). */
export function runImportCli(): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", IMPORT_CLI, "--redownload"], {
      cwd: FOLDER_API,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code, signal) =>
      code === 0 ? resolve() : reject(new Error(`osm:import exited (${signal ?? code})`)),
    );
  });
}
