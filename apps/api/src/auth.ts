import type { Pengguna } from "@workspace/api";
import { account, pengguna, session, verification, type Db } from "@workspace/db";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

export interface AuthConfig {
  /** Public API origin; Google redirects to `${baseUrl}/api/auth/callback/google`. */
  baseUrl: string;
  secret: string;
  /** The only origin trusted for callbacks and cross-origin POSTs. */
  webOrigin: string;
  google: { clientId: string; clientSecret: string };
  /** Parent domain shared by web and `api.` (production). Unset = host-only cookies. */
  cookieDomain: string | undefined;
  production: boolean;
}

/** First word of the Google name, used as the default nama tampilan. */
export function namaDepan(nama: string): string {
  return nama.trim().split(/\s+/)[0] || "Pengguna";
}

/**
 * better-auth options. Kept separate from `createAuth` so tests can add the
 * testUtils plugin to an otherwise identical instance.
 */
export function authOptions(db: Db, config: AuthConfig) {
  return {
    baseURL: config.baseUrl,
    secret: config.secret,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { pengguna, session, account, verification },
    }),
    socialProviders: {
      google: {
        clientId: config.google.clientId,
        clientSecret: config.google.clientSecret,
        prompt: "select_account",
      },
    },
    trustedOrigins: [config.webOrigin],
    user: {
      modelName: "pengguna",
      fields: {
        name: "nama",
        image: "fotoGoogle",
        createdAt: "dibuatPada",
        updatedAt: "diubahPada",
      },
      additionalFields: {
        namaTampilan: { type: "string", required: false, input: false },
        ditahan: { type: "boolean", required: false, defaultValue: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: { ...user, namaTampilan: namaDepan(user.name) },
          }),
        },
      },
    },
    advanced: {
      crossSubDomainCookies: config.cookieDomain
        ? { enabled: true, domain: config.cookieDomain }
        : { enabled: false },
      defaultCookieAttributes: { sameSite: "lax", secure: config.production },
      useSecureCookies: config.production,
      // better-auth skips both checks when it detects a test runner; keep them on everywhere.
      disableOriginCheck: false,
      disableCSRFCheck: false,
    },
    telemetry: { enabled: false },
  } satisfies BetterAuthOptions;
}

export function createAuth(db: Db, config: AuthConfig) {
  return betterAuth(authOptions(db, config));
}

/** What the API needs from a better-auth instance (the real one or a test one). */
export interface AuthServer {
  handler(request: Request): Promise<Response>;
  api: {
    getSession(options: { headers: Headers }): Promise<{ user: SesiUser } | null>;
  };
}

interface SesiUser {
  id: string;
  email: string;
  namaTampilan?: string | null;
  ditahan?: boolean | null;
  createdAt: Date;
}

/** Map a better-auth session user onto the app's own Pengguna. */
export function penggunaDariSesi(user: SesiUser, adminEmails: string[]): Pengguna {
  return {
    id: user.id,
    email: user.email,
    namaTampilan: user.namaTampilan ?? null,
    peran: adminEmails.includes(user.email.toLowerCase()) ? "admin" : "pengguna",
    ditahan: user.ditahan ?? false,
    dibuatPada: user.createdAt,
  };
}
