import { existsSync } from "node:fs";

import { serve } from "@hono/node-server";
import { createDb } from "@workspace/db";

import { DiskPhotoStorage } from "./adapters/disk-photo-storage.ts";
import { unconfiguredPushSender } from "./adapters/unconfigured-push-sender.ts";
import { WebPushSender } from "./adapters/web-push-sender.ts";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { loadConfig } from "./config.ts";
import { runImportCli, startMonthlyImport } from "./monthly-import.ts";
import { OgImage } from "./og/og-image.ts";
import { startScheduler } from "./scheduler.ts";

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
  og: new OgImage(config.ogDir),
  photoDir: config.photoDir,
});

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`[api] listening on http://localhost:${info.port}`);
});

// Occurrence reminders and sending the notification queue, in the same process.
const stopScheduler = startScheduler(deps, config.schedulerIntervalMs);

// Monthly OSM import (production; OSM_MONTHLY_IMPORT). Also runs right away on an empty database.
const stopImport = config.osmMonthlyImport
  ? startMonthlyImport({ db, now: () => new Date(), runImport: runImportCli })
  : () => {};

// Docker/Coolify stops the container with SIGTERM: stop the jobs and finish open requests.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    console.log(`[api] ${signal}: shutting down`);
    stopScheduler();
    stopImport();
    setTimeout(() => process.exit(0), 5_000).unref();
    server.close(() => void db.$client.end().finally(() => process.exit(0)));
  });
}
