import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { perluImporBulanan } from "@workspace/api";
import type { Db } from "@workspace/db";

import { denganKunciTunggal, KUNCI } from "./kunci-tunggal.ts";

export interface DepsImporBulanan {
  db: Db;
  sekarang: () => Date;
  /** Runs the full import (download, osmium, upsert, Foto Arsip). Rejects on failure. */
  jalankanImpor: () => Promise<void>;
}

/** In-memory state of one API process: when it last started an import. */
export interface StatusImporBulanan {
  percobaanTerakhir: Date | null;
}

/**
 * One check of the monthly OSM import (`perluImporBulanan`: 1st of the month 02:00 WIB,
 * and right away on an empty database). Runs it under an advisory lock, so only one API
 * process imports even during a rolling deploy.
 */
export async function cekImporBulanan(
  deps: DepsImporBulanan,
  status: StatusImporBulanan,
): Promise<void> {
  await denganKunciTunggal(deps.db.$client, KUNCI.imporOsmBulanan, async () => {
    const sekarang = deps.sekarang();
    const perlu = await perluImporBulanan(deps.db, {
      sekarang,
      percobaanTerakhir: status.percobaanTerakhir,
    });
    if (!perlu) return;
    status.percobaanTerakhir = sekarang;
    console.log("[impor-osm] memulai impor OSM bulanan");
    try {
      await deps.jalankanImpor();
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
export function mulaiImporBulanan(deps: DepsImporBulanan, cekMs = 15 * 60_000): () => void {
  const status: StatusImporBulanan = { percobaanTerakhir: null };
  let berjalan = false;
  const cek = async () => {
    if (berjalan) return;
    berjalan = true;
    try {
      await cekImporBulanan(deps, status);
    } catch (error) {
      console.error("[impor-osm] pemeriksaan jadwal gagal", error);
    } finally {
      berjalan = false;
    }
  };
  const timer = setInterval(() => void cek(), cekMs);
  void cek();
  return () => clearInterval(timer);
}

// The same CLI as `pnpm osm:impor`, run in a child process so its memory (~400 MB at peak)
// is returned when it ends. tsx is resolved from this package (apps/api).
const CLI_IMPOR = createRequire(import.meta.url).resolve("@workspace/api/osm/cli");
const FOLDER_API = fileURLToPath(new URL("..", import.meta.url));

/** Full Indonesia import with a fresh download (the cached extract would be stale). */
export function jalankanCliImpor(): Promise<void> {
  return new Promise((resolve, reject) => {
    const anak = spawn(process.execPath, ["--import", "tsx", CLI_IMPOR, "--unduh-ulang"], {
      cwd: FOLDER_API,
      stdio: "inherit",
    });
    anak.on("error", reject);
    anak.on("exit", (kode, sinyal) =>
      kode === 0 ? resolve() : reject(new Error(`osm:impor berhenti (${sinyal ?? kode})`)),
    );
  });
}
