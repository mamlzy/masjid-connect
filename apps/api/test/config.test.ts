import { describe, expect, it } from "vitest";

import { loadConfig } from "../src/config.ts";

/** A complete production environment, as the deploy guide lists it. */
const PRODUKSI = {
  NODE_ENV: "production",
  PORT: "3001",
  DATABASE_URL: "postgres://mc:rahasia@db:5432/masjid_connect",
  WEB_ORIGIN: "https://masjidconnect.id",
  BETTER_AUTH_URL: "https://api.masjidconnect.id",
  BETTER_AUTH_SECRET: "x".repeat(44),
  GOOGLE_CLIENT_ID: "123.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "GOCSPX-rahasia",
  COOKIE_DOMAIN: "masjidconnect.id",
  PHOTO_DIR: "/data/foto",
  PHOTO_BASE_URL: "https://api.masjidconnect.id/foto",
  OG_DIR: "/data/og",
  ADMIN_EMAILS: "Admin@Contoh.id, pengurus@contoh.id",
  VAPID_PUBLIC_KEY: "kunci-publik",
  VAPID_PRIVATE_KEY: "kunci-privat",
  VAPID_SUBJECT: "mailto:admin@masjidconnect.id",
};

describe("loadConfig in production", () => {
  it("accepts a complete environment", () => {
    const config = loadConfig(PRODUKSI);
    expect(config).toMatchObject({
      port: 3001,
      webOrigin: "https://masjidconnect.id",
      photoDir: "/data/foto",
      photoBaseUrl: "https://api.masjidconnect.id/foto",
      ogDir: "/data/og",
      adminEmails: ["admin@contoh.id", "pengurus@contoh.id"],
      imporOsmBulanan: true,
      auth: { baseUrl: "https://api.masjidconnect.id", cookieDomain: "masjidconnect.id" },
    });
    expect(config.vapid).not.toBeNull();
  });

  it("names every missing variable in one error", () => {
    const hilang = ["GOOGLE_CLIENT_ID", "WEB_ORIGIN", "COOKIE_DOMAIN", "VAPID_PRIVATE_KEY"];
    const sisa = Object.fromEntries(
      Object.entries(PRODUKSI).filter(([nama]) => !hilang.includes(nama)),
    );
    let pesan = "";
    try {
      loadConfig(sisa);
    } catch (error) {
      pesan = (error as Error).message;
    }
    for (const nama of hilang) {
      expect(pesan).toContain(nama);
    }
  });

  it.each(["BETTER_AUTH_URL", "PHOTO_BASE_URL", "DATABASE_URL", "BETTER_AUTH_SECRET"])(
    "requires %s instead of a localhost default",
    (nama) => {
      expect(() => loadConfig({ ...PRODUKSI, [nama]: undefined })).toThrow(nama);
    },
  );

  it("requires https for the public origins", () => {
    expect(() => loadConfig({ ...PRODUKSI, WEB_ORIGIN: "http://masjidconnect.id" })).toThrow(
      "WEB_ORIGIN",
    );
    expect(() =>
      loadConfig({ ...PRODUKSI, BETTER_AUTH_URL: "http://api.masjidconnect.id" }),
    ).toThrow("BETTER_AUTH_URL");
  });

  it("rejects a WEB_ORIGIN with a path", () => {
    expect(() => loadConfig({ ...PRODUKSI, WEB_ORIGIN: "https://masjidconnect.id/" })).toThrow(
      "WEB_ORIGIN",
    );
  });

  it("requires COOKIE_DOMAIN to cover both the web and the API host", () => {
    expect(() => loadConfig({ ...PRODUKSI, COOKIE_DOMAIN: "api.masjidconnect.id" })).toThrow(
      "COOKIE_DOMAIN",
    );
    expect(() => loadConfig({ ...PRODUKSI, COOKIE_DOMAIN: "contoh.id" })).toThrow("COOKIE_DOMAIN");
    // A www. web host under the same parent is fine; a leading dot is tolerated.
    expect(
      loadConfig({
        ...PRODUKSI,
        WEB_ORIGIN: "https://www.masjidconnect.id",
        COOKIE_DOMAIN: ".masjidconnect.id",
      }).auth.cookieDomain,
    ).toBe("masjidconnect.id");
  });

  it("rejects a short session secret", () => {
    expect(() => loadConfig({ ...PRODUKSI, BETTER_AUTH_SECRET: "pendek" })).toThrow(
      "BETTER_AUTH_SECRET",
    );
  });

  it("rejects a VAPID_SUBJECT that is not mailto: or https:", () => {
    expect(() => loadConfig({ ...PRODUKSI, VAPID_SUBJECT: "admin@masjidconnect.id" })).toThrow(
      "VAPID_SUBJECT",
    );
  });

  it("rejects a PORT that is not a number", () => {
    expect(() => loadConfig({ ...PRODUKSI, PORT: "api" })).toThrow("PORT");
  });

  it("can turn the monthly OSM import off", () => {
    expect(loadConfig({ ...PRODUKSI, IMPOR_OSM_BULANAN: "false" }).imporOsmBulanan).toBe(false);
  });
});

describe("loadConfig in development", () => {
  it("runs with no environment at all, monthly OSM import off", () => {
    const config = loadConfig({ DATABASE_URL: "postgres://mc:mc@localhost:54329/x" });
    expect(config).toMatchObject({
      port: 3001,
      webOrigin: "http://localhost:3000",
      photoBaseUrl: "http://localhost:3001/foto",
      imporOsmBulanan: false,
      vapid: null,
      auth: { baseUrl: "http://localhost:3001", cookieDomain: undefined },
    });
  });
});
