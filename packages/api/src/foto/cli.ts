/**
 * `pnpm foto:arsip`: telusuri referensi Wikimedia Commons Tempat yang baru atau berubah,
 * lalu simpan atribusi dan lisensi Foto Arsipnya. `pnpm osm:impor` juga menjalankannya.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { createDb } from "@workspace/db";
import { devDatabaseUrl, repoRoot } from "@workspace/db/dev";

import { sinkronkanFotoArsip } from "./arsip.ts";
import { commonsHttp } from "./commons.ts";

const envApi = join(repoRoot(), "apps/api/.env");
if (existsSync(envApi)) process.loadEnvFile(envApi);

const db = createDb(devDatabaseUrl());
try {
  const hasil = await sinkronkanFotoArsip(db, commonsHttp(), { waktu: new Date() });
  console.log("[foto arsip] selesai:", hasil);
} finally {
  await db.$client.end();
}
