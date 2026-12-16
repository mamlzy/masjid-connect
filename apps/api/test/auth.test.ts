import { describe, expect, it } from "vitest";

import { API_URL, useServer, WEB_ORIGIN } from "./support/server.ts";

describe("better-auth sessions in oRPC procedures", () => {
  const s = useServer();

  it("a procedure reads the User from the session cookie", async () => {
    const { user, cookie } = await s.signIn({ email: "ahmad@contoh.test", name: "Ahmad Fulan" });

    const profile = await s.client(cookie).profile.me();

    expect(profile).toEqual({
      id: user.id,
      email: "ahmad@contoh.test",
      displayName: "Ahmad",
      role: "user",
      theme: "system",
      city: null,
      createdAt: user.createdAt.toISOString(),
    });
  });

  it("without a session cookie, the visitor is anonymous", async () => {
    await expect(s.client().profile.me()).resolves.toBeNull();
    await expect(s.client().profile.update({ theme: "dark" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("a forged session cookie does not count as signed in", async () => {
    const fake = "better-auth.session_token=token-palsu.tanda-tangan-palsu";
    await expect(s.client(fake).profile.me()).resolves.toBeNull();
  });

  it("an email on the configured Admin list gets the Admin role", async () => {
    const { cookie } = await s.signIn({ email: "Admin@Contoh.test", name: "Pengurus" });

    await expect(s.client(cookie).profile.me()).resolves.toMatchObject({ role: "admin" });
  });
});

describe("Google sign-in and sign-out from web", () => {
  const s = useServer();

  const signIn = (callbackURL: string, origin = WEB_ORIGIN) =>
    s.app.request(`${API_URL}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ provider: "google", callbackURL }),
    });

  it("redirects to Google with the callback on the API", async () => {
    const res = await signIn(`${WEB_ORIGIN}/profil`);

    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    const google = new URL(url);
    expect(google.origin).toBe("https://accounts.google.com");
    expect(google.searchParams.get("client_id")).toBe("google-client-id-test");
    expect(google.searchParams.get("redirect_uri")).toBe(`${API_URL}/api/auth/callback/google`);
  });

  it("rejects a callback to an origin other than web", async () => {
    const res = await signIn("https://evil.test/profil");

    expect(res.status).toBe(403);
  });

  it("sign-out ends the session", async () => {
    const { cookie } = await s.signIn({ email: "ahmad@contoh.test", name: "Ahmad" });

    const res = await s.app.request(`${API_URL}/api/auth/sign-out`, {
      method: "POST",
      headers: { origin: WEB_ORIGIN, cookie },
    });

    expect(res.status).toBe(200);
    await expect(s.client(cookie).profile.me()).resolves.toBeNull();
  });

  it("rejects sign-out from another origin (CSRF)", async () => {
    const { cookie } = await s.signIn({ email: "ahmad@contoh.test", name: "Ahmad" });

    const res = await s.app.request(`${API_URL}/api/auth/sign-out`, {
      method: "POST",
      headers: { origin: "https://evil.test", cookie },
    });

    expect(res.status).toBe(403);
    await expect(s.client(cookie).profile.me()).resolves.not.toBeNull();
  });
});

describe("CORS", () => {
  const s = useServer();

  const preflight = (origin: string) =>
    s.app.request(`${API_URL}/rpc/profile/me`, {
      method: "OPTIONS",
      headers: { origin, "access-control-request-method": "POST" },
    });

  it("allows the web origin with credentials", async () => {
    const res = await preflight(WEB_ORIGIN);

    expect(res.headers.get("access-control-allow-origin")).toBe(WEB_ORIGIN);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("does not allow other origins", async () => {
    const res = await preflight("https://evil.test");

    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("cookies in production", () => {
  const s = useServer({ production: true, cookieDomain: "masjid.test" });

  it("are set on the parent domain so web and api. can read them", async () => {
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
