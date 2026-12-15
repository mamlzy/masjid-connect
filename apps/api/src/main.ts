import { existsSync } from "node:fs";

import { serve } from "@hono/node-server";
import { createDb } from "@workspace/db";

import { DiskPhotoStorage } from "./adapters/disk-photo-storage.ts";
import { unconfiguredPushSender } from "./adapters/unconfigured-push-sender.ts";
import { createApp } from "./app.ts";
import { createAuth } from "./auth.ts";
import { loadConfig } from "./config.ts";
import { GambarOg } from "./og/gambar-og.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

const config = loadConfig();
const db = createDb(config.databaseUrl);
const app = createApp(
  {
    db,
    clock: { now: () => new Date() },
    photoStorage: new DiskPhotoStorage(config.photoDir, config.photoBaseUrl),
    pushSender: unconfiguredPushSender,
  },
  {
    webOrigin: config.webOrigin,
    auth: createAuth(db, config.auth),
    adminEmails: config.adminEmails,
    og: new GambarOg(config.ogDir),
    fotoDir: config.photoDir,
  },
);

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`[api] listening on http://localhost:${info.port}`);
});
