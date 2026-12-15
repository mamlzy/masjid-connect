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
  /** Impor OSM bulanan di dalam proses API (`IMPOR_OSM_BULANAN`; default nyala di production). */
  imporOsmBulanan: boolean;
}

const DEV_SECRET = "dev-only-secret-ganti-di-production-0123456789";

/** better-auth signs sessions with it; `openssl rand -base64 32` gives 44 characters. */
const PANJANG_SECRET_MINIMAL = 32;

type Env = Record<string, string | undefined>;

/**
 * Reads the API configuration from the environment. Local dev works with no variables
 * at all. With `NODE_ENV=production` every variable the deploy guide lists is checked,
 * and all problems are reported in one error so a deploy fails with the full list.
 */
export function loadConfig(env: Env = process.env): Config {
  const production = env.NODE_ENV === "production";
  const masalah: string[] = [];

  /** Must be set in production; in dev falls back to `devDefault`. */
  const required = (name: string, devDefault: string) => {
    const value = env[name];
    if (value) return value;
    if (production) masalah.push(`${name} is required in production`);
    return devDefault;
  };

  const port = Number(env.PORT || 3001);
  if (!Number.isInteger(port) || port <= 0) masalah.push(`PORT must be a port number`);

  const databaseUrl = required("DATABASE_URL", production ? "" : devDatabaseUrl());
  const webOrigin = required("WEB_ORIGIN", "http://localhost:3000");
  const baseUrl = required("BETTER_AUTH_URL", `http://localhost:${port}`);
  const photoBaseUrl = required("PHOTO_BASE_URL", `http://localhost:${port}/foto`);
  const secret = required("BETTER_AUTH_SECRET", DEV_SECRET);
  const cookieDomain = required("COOKIE_DOMAIN", "").replace(/^\./, "") || undefined;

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
  if (!production && (!vapid.publicKey || !vapid.privateKey)) {
    console.warn(
      "[api] VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY are not set; push notifications are off",
    );
  }

  const adminEmails = (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  if (production) {
    periksaOrigin("WEB_ORIGIN", webOrigin, masalah);
    periksaOrigin("BETTER_AUTH_URL", baseUrl, masalah);
    if (env.PHOTO_BASE_URL && !env.PHOTO_BASE_URL.startsWith("https://")) {
      masalah.push("PHOTO_BASE_URL must be an https:// URL");
    }
    if (env.BETTER_AUTH_SECRET && secret.length < PANJANG_SECRET_MINIMAL) {
      masalah.push(`BETTER_AUTH_SECRET must be at least ${PANJANG_SECRET_MINIMAL} characters`);
    }
    if (cookieDomain) {
      for (const [name, url] of [
        ["WEB_ORIGIN", webOrigin],
        ["BETTER_AUTH_URL", baseUrl],
      ] as const) {
        const host = hostDari(url);
        if (host && host !== cookieDomain && !host.endsWith(`.${cookieDomain}`)) {
          masalah.push(
            `COOKIE_DOMAIN (${cookieDomain}) must be a parent domain of ${name} (${host})`,
          );
        }
      }
    }
    if (env.VAPID_SUBJECT && !/^(mailto:|https:\/\/)/.test(vapid.subject)) {
      masalah.push("VAPID_SUBJECT must start with mailto: or https://");
    }
    if (adminEmails.length === 0) console.warn("[api] ADMIN_EMAILS is empty; nobody is Admin");
  }

  if (masalah.length > 0) {
    throw new Error(`Invalid configuration:\n- ${masalah.join("\n- ")}`);
  }

  return {
    port,
    databaseUrl,
    webOrigin,
    photoDir: resolve(env.PHOTO_DIR ?? "./data/foto"),
    photoBaseUrl,
    ogDir: resolve(env.OG_DIR ?? "./data/og"),
    adminEmails,
    vapid: vapid.publicKey && vapid.privateKey ? vapid : null,
    penjadwalMs: Number(env.PENJADWAL_MS ?? 60_000),
    imporOsmBulanan: env.IMPOR_OSM_BULANAN ? env.IMPOR_OSM_BULANAN === "true" : production,
    auth: { baseUrl, secret, webOrigin, google, cookieDomain, production },
  };
}

function hostDari(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** An https origin exactly: scheme + host (+ port), no path or trailing slash. */
function periksaOrigin(name: string, value: string, masalah: string[]) {
  if (!value) return;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    masalah.push(`${name} must be a URL like https://example.id`);
    return;
  }
  if (url.protocol !== "https:") masalah.push(`${name} must use https://`);
  if (url.origin !== value) masalah.push(`${name} must be an origin only (${url.origin}), no path`);
}
