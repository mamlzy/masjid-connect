import { existsSync } from "node:fs";

import { serve } from "@hono/node-server";
import { createDb } from "@workspace/db";

import { DiskPhotoStorage } from "./adapters/disk-photo-storage.ts";
import { unconfiguredPushSender } from "./adapters/unconfigured-push-sender.ts";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";

if (existsSync(".env")) process.loadEnvFile(".env");

const config = loadConfig();
const app = createApp(
  {
    db: createDb(config.databaseUrl),
    clock: { now: () => new Date() },
    photoStorage: new DiskPhotoStorage(config.photoDir, config.photoBaseUrl),
    pushSender: unconfiguredPushSender,
  },
  { webOrigin: config.webOrigin },
);

serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`[api] listening on http://localhost:${info.port}`);
});
