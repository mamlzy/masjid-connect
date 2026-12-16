import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { perluImporBulanan } from "@workspace/api";
import type { Db } from "@workspace/db";

import { withSingleLock, LOCK_KEY } from "./kunci-tunggal.ts";

export interface MonthlyImportDeps {
  db: Db;
  now: () => Date;
  /** Runs the full import (download, osmium, upsert, Foto Arsip). Rejects on failure. */
  runImport: () => Promise<void>;
}

/** In-memory state of one API process: when it last started an import. */
export interface MonthlyImportStatus {
  lastAttempt: Date | null;
}

/**
 * One check of the monthly OSM import (`perluImporBulanan`: 1st of the month 02:00 WIB,
 * and right away on an empty database). Runs it under an advisory lock, so only one API
 * process imports even during a rolling deploy.
 */
export async function checkMonthlyImport(
  deps: MonthlyImportDeps,
  status: MonthlyImportStatus,
): Promise<void> {
  await withSingleLock(deps.db.$client, LOCK_KEY.osmMonthlyImport, async () => {
    const now = deps.now();
    const needed = await perluImporBulanan(deps.db, {
      now,
      lastAttempt: status.lastAttempt,
    });
    if (!needed) return;
    status.lastAttempt = now;
    console.log("[impor-osm] memulai impor OSM bulanan");
    try {
      await deps.runImport();
      console.log("[impor-osm] impor OSM bulanan selesai");
    } catch (error) {
      console.error(
        "[impor-osm] impor OSM bulanan gagal; dicoba lagi paling cepat 6 jam lagi",
        error,
      );
    }
  });
}

/** Checks every `cekMs` (default 15 min). Checks never overlap in one process. */
export function startMonthlyImport(deps: MonthlyImportDeps, checkMs = 15 * 60_000): () => void {
  const status: MonthlyImportStatus = { lastAttempt: null };
  let running = false;
  const check = async () => {
    if (running) return;
    running = true;
    try {
      await checkMonthlyImport(deps, status);
    } catch (error) {
      console.error("[impor-osm] pemeriksaan jadwal gagal", error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void check(), checkMs);
  void check();
  return () => clearInterval(timer);
}

// The same CLI as `pnpm osm:impor`, run in a child process so its memory (~400 MB at peak)
// is returned when it ends. tsx is resolved from this package (apps/api).
const IMPORT_CLI = createRequire(import.meta.url).resolve("@workspace/api/osm/cli");
const FOLDER_API = fileURLToPath(new URL("..", import.meta.url));

/** Full Indonesia import with a fresh download (the cached extract would be stale). */
export function runImportCli(): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", IMPORT_CLI, "--unduh-ulang"], {
      cwd: FOLDER_API,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code, signal) =>
      code === 0 ? resolve() : reject(new Error(`osm:impor berhenti (${signal ?? code})`)),
    );
  });
}
