import { resolve } from "node:path";

import { devDatabaseUrl } from "@workspace/db/dev";

import type { AuthConfig } from "./auth.ts";

export interface Config {
  port: number;
  databaseUrl: string;
  /** Exact web origin allowed by CORS (with credentials). */
  webOrigin: string;
  photoDir: string;
  photoBaseUrl: string;
  /** Cache gambar preview share (dibuat ulang bila hilang). */
  ogDir: string;
  /** Lower-cased emails that get peran Admin (`ADMIN_EMAILS`, comma-separated). */
  adminEmails: string[];
  auth: AuthConfig;
}

const DEV_SECRET = "dev-only-secret-ganti-di-production-0123456789";

export function loadConfig(env = process.env): Config {
  const production = env.NODE_ENV === "production";
  /** Must be set in production; in dev falls back to `devDefault`. */
  const required = (name: string, devDefault: string) => {
    const value = env[name];
    if (value) return value;
    if (production) throw new Error(`${name} is required in production`);
    return devDefault;
  };

  const port = Number(env.PORT ?? 3001);
  const databaseUrl = env.DATABASE_URL ?? (production ? undefined : devDatabaseUrl());
  if (!databaseUrl) throw new Error("DATABASE_URL is required in production");
  const webOrigin = env.WEB_ORIGIN ?? "http://localhost:3000";

  const google = {
    clientId: required("GOOGLE_CLIENT_ID", ""),
    clientSecret: required("GOOGLE_CLIENT_SECRET", ""),
  };
  if (!google.clientId) console.warn("[api] GOOGLE_CLIENT_ID is not set; login Google won't work");

  return {
    port,
    databaseUrl,
    webOrigin,
    photoDir: resolve(env.PHOTO_DIR ?? "./data/foto"),
    photoBaseUrl: env.PHOTO_BASE_URL ?? `http://localhost:${port}/foto`,
    ogDir: resolve(env.OG_DIR ?? "./data/og"),
    adminEmails: (env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
    auth: {
      baseUrl: env.BETTER_AUTH_URL ?? `http://localhost:${port}`,
      secret: required("BETTER_AUTH_SECRET", DEV_SECRET),
      webOrigin,
      google,
      cookieDomain: env.COOKIE_DOMAIN || undefined,
      production,
    },
  };
}
