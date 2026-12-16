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
  /** Share preview image cache (regenerated when missing). */
  ogDir: string;
  /** Lower-cased emails that get the Admin role (`ADMIN_EMAILS`, comma-separated). */
  adminEmails: string[];
  auth: AuthConfig;
  /** Web Push. null = push off (dev without keys); required in production. */
  vapid: VapidConfig | null;
  /** Notification scheduler interval (reminders + sending the queue). */
  schedulerIntervalMs: number;
  /** Monthly OSM import in the API process (`OSM_MONTHLY_IMPORT`; on by default in production). */
  osmMonthlyImport: boolean;
}

const DEV_SECRET = "dev-only-secret-change-in-production-0123456789";

/** better-auth signs sessions with it; `openssl rand -base64 32` gives 44 characters. */
const MIN_SECRET_LENGTH = 32;

type Env = Record<string, string | undefined>;

/**
 * Reads the API configuration from the environment. Local dev works with no variables
 * at all. With `NODE_ENV=production` every variable the deploy guide lists is checked,
 * and all problems are reported in one error so a deploy fails with the full list.
 */
export function loadConfig(env: Env = process.env): Config {
  const production = env.NODE_ENV === "production";
  const problems: string[] = [];

  /** Must be set in production; in dev falls back to `devDefault`. */
  const required = (name: string, devDefault: string) => {
    const value = env[name];
    if (value) return value;
    if (production) problems.push(`${name} is required in production`);
    return devDefault;
  };

  const port = Number(env.PORT || 3001);
  if (!Number.isInteger(port) || port <= 0) problems.push(`PORT must be a port number`);

  const databaseUrl = required("DATABASE_URL", production ? "" : devDatabaseUrl());
  const webOrigin = required("WEB_ORIGIN", "http://localhost:3000");
  const baseUrl = required("BETTER_AUTH_URL", `http://localhost:${port}`);
  const photoBaseUrl = required("PHOTO_BASE_URL", `http://localhost:${port}/photos`);
  const secret = required("BETTER_AUTH_SECRET", DEV_SECRET);
  const cookieDomain = required("COOKIE_DOMAIN", "").replace(/^\./, "") || undefined;

  const google = {
    clientId: required("GOOGLE_CLIENT_ID", ""),
    clientSecret: required("GOOGLE_CLIENT_SECRET", ""),
  };
  if (!google.clientId) console.warn("[api] GOOGLE_CLIENT_ID is not set; Google login won't work");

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
    checkOrigin("WEB_ORIGIN", webOrigin, problems);
    checkOrigin("BETTER_AUTH_URL", baseUrl, problems);
    if (env.PHOTO_BASE_URL && !env.PHOTO_BASE_URL.startsWith("https://")) {
      problems.push("PHOTO_BASE_URL must be an https:// URL");
    }
    if (env.BETTER_AUTH_SECRET && secret.length < MIN_SECRET_LENGTH) {
      problems.push(`BETTER_AUTH_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
    }
    if (cookieDomain) {
      for (const [name, url] of [
        ["WEB_ORIGIN", webOrigin],
        ["BETTER_AUTH_URL", baseUrl],
      ] as const) {
        const host = hostOf(url);
        if (host && host !== cookieDomain && !host.endsWith(`.${cookieDomain}`)) {
          problems.push(
            `COOKIE_DOMAIN (${cookieDomain}) must be a parent domain of ${name} (${host})`,
          );
        }
      }
    }
    if (env.VAPID_SUBJECT && !/^(mailto:|https:\/\/)/.test(vapid.subject)) {
      problems.push("VAPID_SUBJECT must start with mailto: or https://");
    }
    if (adminEmails.length === 0) console.warn("[api] ADMIN_EMAILS is empty; nobody is Admin");
  }

  if (problems.length > 0) {
    throw new Error(`Invalid configuration:\n- ${problems.join("\n- ")}`);
  }

  return {
    port,
    databaseUrl,
    webOrigin,
    photoDir: resolve(env.PHOTO_DIR ?? "./data/photos"),
    photoBaseUrl,
    ogDir: resolve(env.OG_DIR ?? "./data/og"),
    adminEmails,
    vapid: vapid.publicKey && vapid.privateKey ? vapid : null,
    schedulerIntervalMs: Number(env.SCHEDULER_INTERVAL_MS ?? 60_000),
    osmMonthlyImport: env.OSM_MONTHLY_IMPORT ? env.OSM_MONTHLY_IMPORT === "true" : production,
    auth: { baseUrl, secret, webOrigin, google, cookieDomain, production },
  };
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** An https origin exactly: scheme + host (+ port), no path or trailing slash. */
function checkOrigin(name: string, value: string, problems: string[]) {
  if (!value) return;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    problems.push(`${name} must be a URL like https://example.id`);
    return;
  }
  if (url.protocol !== "https:") problems.push(`${name} must use https://`);
  if (url.origin !== value)
    problems.push(`${name} must be an origin only (${url.origin}), no path`);
}
