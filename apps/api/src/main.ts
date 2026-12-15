import { existsSync } from "node:fs";

import { serve } from "@hono/node-server";
import { createDb } from "@workspace/db";

import { DiskPhotoStorage } from "./adapters/disk-photo-storage.ts";
import { unconfiguredPushSender } from "./adapters/unconfigured-push-sender.ts";
import { WebPushSender } from "./adapters/web-push-sender.ts";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { loadConfig } from "./config.ts";
import { jalankanCliImpor, mulaiImporBulanan } from "./impor-bulanan.ts";
import { GambarOg } from "./og/gambar-og.ts";
import { mulaiPenjadwal } from "./penjadwal.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

const config = loadConfig();
const db = createDb(config.databaseUrl);
const deps = {
  db,
  clock: { now: () => new Date() },
  photoStorage: new DiskPhotoStorage(config.photoDir, config.photoBaseUrl),
  pushSender: config.vapid ? new WebPushSender(config.vapid) : unconfiguredPushSender,
};
const app = createApp(deps, {
  webOrigin: config.webOrigin,
  auth: createAuth(db, config.auth),
  adminEmails: config.adminEmails,
  og: new GambarOg(config.ogDir),
  fotoDir: config.photoDir,
});

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`[api] listening on http://localhost:${info.port}`);
});

// Pengingat Sesi dan pengiriman antrean notifikasi, di proses yang sama.
const hentikanPenjadwal = mulaiPenjadwal(deps, config.penjadwalMs);

// Impor OSM bulanan (production; IMPOR_OSM_BULANAN). Juga langsung jalan di database kosong.
const hentikanImpor = config.imporOsmBulanan
  ? mulaiImporBulanan({ db, sekarang: () => new Date(), jalankanImpor: jalankanCliImpor })
  : () => {};

// Docker/Coolify stops the container with SIGTERM: stop the jobs and finish open requests.
for (const sinyal of ["SIGTERM", "SIGINT"] as const) {
  process.once(sinyal, () => {
    console.log(`[api] ${sinyal}: shutting down`);
    hentikanPenjadwal();
    hentikanImpor();
    setTimeout(() => process.exit(0), 5_000).unref();
    server.close(() => void db.$client.end().finally(() => process.exit(0)));
  });
}
