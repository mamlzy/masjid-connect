import { describe, expect, it } from "vitest";

import { API_URL, useServer, WEB_ORIGIN } from "./support/server.ts";

describe("sesi better-auth di prosedur oRPC", () => {
  const s = useServer();

  it("prosedur membaca Pengguna dari cookie sesi", async () => {
    const { user, cookie } = await s.masuk({ email: "ahmad@contoh.test", name: "Ahmad Fulan" });

    const profil = await s.client(cookie).profil.saya();

    expect(profil).toEqual({
      id: user.id,
      email: "ahmad@contoh.test",
      namaTampilan: "Ahmad",
      peran: "pengguna",
      tema: "sistem",
      kota: null,
      dibuatPada: user.createdAt.toISOString(),
    });
  });

  it("tanpa cookie sesi, pengunjung dianggap anonim", async () => {
    await expect(s.client().profil.saya()).resolves.toBeNull();
    await expect(s.client().profil.ubah({ tema: "gelap" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("cookie sesi yang dipalsukan tidak dianggap login", async () => {
    const palsu = "better-auth.session_token=token-palsu.tanda-tangan-palsu";
    await expect(s.client(palsu).profil.saya()).resolves.toBeNull();
  });

  it("email di daftar Admin konfigurasi mendapat peran Admin", async () => {
    const { cookie } = await s.masuk({ email: "Admin@Contoh.test", name: "Pengurus" });

    await expect(s.client(cookie).profil.saya()).resolves.toMatchObject({ peran: "admin" });
  });
});

describe("login dan logout Google dari web", () => {
  const s = useServer();

  const signIn = (callbackURL: string, origin = WEB_ORIGIN) =>
    s.app.request(`${API_URL}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ provider: "google", callbackURL }),
    });

  it("mengarahkan ke Google dengan callback di API", async () => {
    const res = await signIn(`${WEB_ORIGIN}/profil`);

    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    const google = new URL(url);
    expect(google.origin).toBe("https://accounts.google.com");
    expect(google.searchParams.get("client_id")).toBe("google-client-id-test");
    expect(google.searchParams.get("redirect_uri")).toBe(`${API_URL}/api/auth/callback/google`);
  });

  it("menolak callback ke origin selain web", async () => {
    const res = await signIn("https://jahat.test/profil");

    expect(res.status).toBe(403);
  });

  it("logout mengakhiri sesi", async () => {
    const { cookie } = await s.masuk({ email: "ahmad@contoh.test", name: "Ahmad" });

    const res = await s.app.request(`${API_URL}/api/auth/sign-out`, {
      method: "POST",
      headers: { origin: WEB_ORIGIN, cookie },
    });

    expect(res.status).toBe(200);
    await expect(s.client(cookie).profil.saya()).resolves.toBeNull();
  });

  it("menolak logout dari origin lain (CSRF)", async () => {
    const { cookie } = await s.masuk({ email: "ahmad@contoh.test", name: "Ahmad" });

    const res = await s.app.request(`${API_URL}/api/auth/sign-out`, {
      method: "POST",
      headers: { origin: "https://jahat.test", cookie },
    });

    expect(res.status).toBe(403);
    await expect(s.client(cookie).profil.saya()).resolves.not.toBeNull();
  });
});

describe("CORS", () => {
  const s = useServer();

  const preflight = (origin: string) =>
    s.app.request(`${API_URL}/rpc/profil/saya`, {
      method: "OPTIONS",
      headers: { origin, "access-control-request-method": "POST" },
    });

  it("mengizinkan origin web dengan credentials", async () => {
    const res = await preflight(WEB_ORIGIN);

    expect(res.headers.get("access-control-allow-origin")).toBe(WEB_ORIGIN);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("tidak mengizinkan origin lain", async () => {
    const res = await preflight("https://jahat.test");

    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("cookie di production", () => {
  const s = useServer({ production: true, cookieDomain: "masjid.test" });

  it("di-set ke domain induk agar terbaca web dan api.", async () => {
    const res = await s.app.request(`${API_URL}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { origin: WEB_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ provider: "google", callbackURL: `${WEB_ORIGIN}/profil` }),
    });

    const [cookie] = res.headers.getSetCookie();
    expect(cookie).toContain("Domain=masjid.test");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
  });
});
