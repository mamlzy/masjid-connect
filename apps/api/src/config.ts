import { resolve } from "node:path";

import { devDatabaseUrl } from "@workspace/db/dev";

export interface Config {
  port: number;
  databaseUrl: string;
  /** Exact web origin allowed by CORS (with credentials). */
  webOrigin: string;
  photoDir: string;
  photoBaseUrl: string;
}

export function loadConfig(env = process.env): Config {
  const production = env.NODE_ENV === "production";
  const port = Number(env.PORT ?? 3001);
  const databaseUrl = env.DATABASE_URL ?? (production ? undefined : devDatabaseUrl());
  if (!databaseUrl) throw new Error("DATABASE_URL is required in production");
  return {
    port,
    databaseUrl,
    webOrigin: env.WEB_ORIGIN ?? "http://localhost:3000",
    photoDir: resolve(env.PHOTO_DIR ?? "./data/foto"),
    photoBaseUrl: env.PHOTO_BASE_URL ?? `http://localhost:${port}/foto`,
  };
}
