import { resolve } from "node:path";

import { devDatabaseUrl } from "@workspace/db/dev";

import type { VapidConfig } from "./adapters/web-push-sender.ts";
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
  /** Web Push. null = push off (dev without keys); required in production. */
  vapid: VapidConfig | null;
  /** Interval penjadwal notifikasi (pengingat + kirim antrean). */
  penjadwalMs: number;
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

  const vapid = {
    publicKey: required("VAPID_PUBLIC_KEY", ""),
    privateKey: required("VAPID_PRIVATE_KEY", ""),
    subject: required("VAPID_SUBJECT", "mailto:admin@masjidconnect.invalid"),
  };
  if (!vapid.publicKey || !vapid.privateKey) {
    console.warn(
      "[api] VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY are not set; push notifications are off",
    );
  }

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
    vapid: vapid.publicKey && vapid.privateKey ? vapid : null,
    penjadwalMs: Number(env.PENJADWAL_MS ?? 60_000),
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
