import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";
import type { AppRouter } from "@workspace/api";
import { createTestDatabase, truncateAll, type TestDatabase } from "@workspace/db/dev";
import { betterAuth } from "better-auth";
import { testUtils } from "better-auth/plugins";
import { afterAll, beforeAll, beforeEach, inject } from "vitest";

import { DiskPhotoStorage } from "../../src/adapters/disk-photo-storage.ts";
import { createApp } from "../../src/app.ts";
import { authOptions, type AuthConfig } from "../../src/auth.ts";
import { GambarOg, type GambarKartu } from "../../src/og/gambar-og.ts";

export const WEB_ORIGIN = "http://web.test";
export const API_URL = "http://api.test";

const unused = () => {
  throw new Error("not used in these tests");
};

/**
 * The real Hono app with a real better-auth (plus its testUtils plugin) against a fresh
 * database. Tests talk to it over `app.request()`; sessions come from testUtils.
 */
export function useServer(
  overrides: Partial<AuthConfig> = {},
  adminEmails: string[] = ["admin@contoh.test"],
  /** Renderer gambar preview share; default renderer sungguhan. */
  gambarKartu?: GambarKartu,
) {
  let database: TestDatabase | undefined;
  const ogDir = mkdtempSync(join(tmpdir(), "mc-og-"));
  const fotoDir = mkdtempSync(join(tmpdir(), "mc-foto-"));
  const config: AuthConfig = {
    baseUrl: API_URL,
    secret: "rahasia-test-yang-cukup-panjang-untuk-better-auth",
    webOrigin: WEB_ORIGIN,
    google: { clientId: "google-client-id-test", clientSecret: "google-secret-test" },
    cookieDomain: undefined,
    production: false,
    ...overrides,
  };

  const build = (db: TestDatabase["db"]) => {
    const auth = betterAuth({ ...authOptions(db, config), plugins: [testUtils()] });
    const app = createApp(
      {
        db,
        clock: { now: () => new Date() },
        photoStorage: new DiskPhotoStorage(fotoDir, `${API_URL}/foto`),
        pushSender: { vapidPublicKey: null, send: unused },
      },
      {
        webOrigin: config.webOrigin,
        auth,
        adminEmails,
        og: new GambarOg(ogDir, gambarKartu),
        fotoDir,
      },
    );
    return { auth, app };
  };
  let built: ReturnType<typeof build> | undefined;
  const ready = () => {
    if (!built) throw new Error("useServer: only ready inside tests/hooks");
    return built;
  };

  const server = {
    get app() {
      return ready().app;
    },

    /** The test database, for arranging data. */
    get db() {
      if (!database) throw new Error("useServer: only ready inside tests/hooks");
      return database.db;
    },

    /** Disk cache folder of the share preview images. */
    ogDir,

    /** Save a user through better-auth (runs its hooks) and return a logged-in cookie. */
    async masuk(user: { email: string; name: string }) {
      const test = (await ready().auth.$context).test;
      const saved = await test.saveUser(test.createUser(user));
      const headers = await test.getAuthHeaders({ userId: saved.id });
      return { user: saved, cookie: headers.get("cookie") ?? "" };
    },

    /** oRPC client over HTTP, optionally carrying a session cookie. */
    client(cookie?: string): RouterClient<AppRouter> {
      const link = new RPCLink({
        url: `${API_URL}/rpc`,
        headers: cookie ? { cookie } : {},
        fetch: async (request) => ready().app.fetch(request),
      });
      return createORPCClient(link);
    },
  };

  beforeAll(async () => {
    database = await createTestDatabase(inject("templateDb"));
    built = build(database.db);
  });
  afterAll(async () => {
    await database?.dispose();
    rmSync(ogDir, { recursive: true, force: true });
    rmSync(fotoDir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    if (database) await truncateAll(database.db);
  });

  return server;
}
