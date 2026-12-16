import { describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.ts";

/** A complete production environment, as the deploy guide lists it. */
const PRODUCTION = {
  NODE_ENV: "production",
  PORT: "3001",
  DATABASE_URL: "postgres://mc:rahasia@db:5432/masjid_connect",
  WEB_ORIGIN: "https://masjidconnect.id",
  BETTER_AUTH_URL: "https://api.masjidconnect.id",
  BETTER_AUTH_SECRET: "x".repeat(44),
  GOOGLE_CLIENT_ID: "123.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "GOCSPX-rahasia",
  COOKIE_DOMAIN: "masjidconnect.id",
  PHOTO_DIR: "/data/photos",
  PHOTO_BASE_URL: "https://api.masjidconnect.id/photos",
  OG_DIR: "/data/og",
  ADMIN_EMAILS: "Admin@Contoh.id, pengurus@contoh.id",
  VAPID_PUBLIC_KEY: "kunci-publik",
  VAPID_PRIVATE_KEY: "kunci-privat",
  VAPID_SUBJECT: "mailto:admin@masjidconnect.id",
};

describe("loadConfig in production", () => {
  it("accepts a complete environment", () => {
    const config = loadConfig(PRODUCTION);
    expect(config).toMatchObject({
      port: 3001,
      webOrigin: "https://masjidconnect.id",
      photoDir: "/data/photos",
      photoBaseUrl: "https://api.masjidconnect.id/photos",
      ogDir: "/data/og",
      adminEmails: ["admin@contoh.id", "pengurus@contoh.id"],
      osmMonthlyImport: true,
      auth: { baseUrl: "https://api.masjidconnect.id", cookieDomain: "masjidconnect.id" },
    });
    expect(config.vapid).not.toBeNull();
  });

  it("names every missing variable in one error", () => {
    const missing = ["GOOGLE_CLIENT_ID", "WEB_ORIGIN", "COOKIE_DOMAIN", "VAPID_PRIVATE_KEY"];
    const remaining = Object.fromEntries(
      Object.entries(PRODUCTION).filter(([name]) => !missing.includes(name)),
    );
    let message = "";
    try {
      loadConfig(remaining);
    } catch (error) {
      message = (error as Error).message;
    }
    for (const name of missing) {
      expect(message).toContain(name);
    }
  });

  it.each(["BETTER_AUTH_URL", "PHOTO_BASE_URL", "DATABASE_URL", "BETTER_AUTH_SECRET"])(
    "requires %s instead of a localhost default",
    (name) => {
      expect(() => loadConfig({ ...PRODUCTION, [name]: undefined })).toThrow(name);
    },
  );

  it("requires https for the public origins", () => {
    expect(() => loadConfig({ ...PRODUCTION, WEB_ORIGIN: "http://masjidconnect.id" })).toThrow(
      "WEB_ORIGIN",
    );
    expect(() =>
      loadConfig({ ...PRODUCTION, BETTER_AUTH_URL: "http://api.masjidconnect.id" }),
    ).toThrow("BETTER_AUTH_URL");
  });

  it("rejects a WEB_ORIGIN with a path", () => {
    expect(() => loadConfig({ ...PRODUCTION, WEB_ORIGIN: "https://masjidconnect.id/" })).toThrow(
      "WEB_ORIGIN",
    );
  });

  it("requires COOKIE_DOMAIN to cover both the web and the API host", () => {
    expect(() => loadConfig({ ...PRODUCTION, COOKIE_DOMAIN: "api.masjidconnect.id" })).toThrow(
      "COOKIE_DOMAIN",
    );
    expect(() => loadConfig({ ...PRODUCTION, COOKIE_DOMAIN: "contoh.id" })).toThrow(
      "COOKIE_DOMAIN",
    );
    // A www. web host under the same parent is fine; a leading dot is tolerated.
    expect(
      loadConfig({
        ...PRODUCTION,
        WEB_ORIGIN: "https://www.masjidconnect.id",
        COOKIE_DOMAIN: ".masjidconnect.id",
      }).auth.cookieDomain,
    ).toBe("masjidconnect.id");
  });

  it("rejects a short session secret", () => {
    expect(() => loadConfig({ ...PRODUCTION, BETTER_AUTH_SECRET: "pendek" })).toThrow(
      "BETTER_AUTH_SECRET",
    );
  });

  it("rejects a VAPID_SUBJECT that is not mailto: or https:", () => {
    expect(() => loadConfig({ ...PRODUCTION, VAPID_SUBJECT: "admin@masjidconnect.id" })).toThrow(
      "VAPID_SUBJECT",
    );
  });

  it("rejects a PORT that is not a number", () => {
    expect(() => loadConfig({ ...PRODUCTION, PORT: "api" })).toThrow("PORT");
  });

  it("can turn the monthly OSM import off", () => {
    expect(loadConfig({ ...PRODUCTION, OSM_MONTHLY_IMPORT: "false" }).osmMonthlyImport).toBe(false);
  });
});

describe("loadConfig in development", () => {
  it("runs with no environment at all, monthly OSM import off", () => {
    const config = loadConfig({ DATABASE_URL: "postgres://mc:mc@localhost:54329/x" });
    expect(config).toMatchObject({
      port: 3001,
      webOrigin: "http://localhost:3000",
      photoBaseUrl: "http://localhost:3001/photos",
      osmMonthlyImport: false,
      vapid: null,
      auth: { baseUrl: "http://localhost:3001", cookieDomain: undefined },
    });
  });
});
