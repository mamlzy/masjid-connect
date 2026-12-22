import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";

describe("profile.me", () => {
  const t = useSeam1();

  it("returns null for an anonymous visitor", async () => {
    await expect(t.anonymous().profile.me()).resolves.toBeNull();
  });

  it("returns the signed-in User's profile", async () => {
    const profile = await t
      .user({
        id: "ahmad",
        email: "ahmad@contoh.test",
        displayName: "Ahmad",
        createdAt: new Date("2026-12-14T08:00:00+07:00"),
      })
      .profile.me();

    expect(profile).toEqual({
      id: "ahmad",
      email: "ahmad@contoh.test",
      displayName: "Ahmad",
      role: "user",
      theme: "system",
      city: null,
      createdAt: "2026-12-14T01:00:00.000Z",
    });
  });
});

describe("profile.update", () => {
  const t = useSeam1();

  it("rejects anonymous visitors", async () => {
    await expect(t.anonymous().profile.update({ displayName: "Siapa" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("changes the display name (surrounding spaces trimmed)", async () => {
    const me = t.user({ displayName: "Ahmad" });

    await me.profile.update({ displayName: "  Abu Hasan  " });

    expect(await me.profile.me()).toMatchObject({ displayName: "Abu Hasan" });
  });

  it("rejects an empty or too long display name", async () => {
    const me = t.user({ displayName: "Ahmad" });

    await expect(me.profile.update({ displayName: "   " })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(me.profile.update({ displayName: "a".repeat(41) })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(await me.profile.me()).toMatchObject({ displayName: "Ahmad" });
  });

  it("stores the theme preference, including going back to the system theme", async () => {
    const me = t.user();

    await me.profile.update({ theme: "dark" });
    expect(await me.profile.me()).toMatchObject({ theme: "dark" });

    await me.profile.update({ theme: "system" });
    expect(await me.profile.me()).toMatchObject({ theme: "system" });
  });

  it("stores the chosen city and can clear it", async () => {
    const me = t.user();

    await me.profile.update({ city: "bandung" });
    expect(await me.profile.me()).toMatchObject({ city: "bandung" });

    await me.profile.update({ city: null });
    expect(await me.profile.me()).toMatchObject({ city: null });
  });

  it("stores a kabupaten/kota outside the six shortcuts", async () => {
    const me = t.user();

    await me.profile.update({ city: "kota-surabaya" });
    expect(await me.profile.me()).toMatchObject({ city: "kota-surabaya" });

    await me.profile.update({ city: "kabupaten-bogor" });
    expect(await me.profile.me()).toMatchObject({ city: "kabupaten-bogor" });
  });

  it("rejects an unknown theme or city", async () => {
    const me = t.user();

    await expect(
      // @ts-expect-error -- not a theme
      me.profile.update({ theme: "biru" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(me.profile.update({ city: "atlantis" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(await me.profile.me()).toMatchObject({ theme: "system", city: null });
  });

  it("only changes your own profile", async () => {
    const ahmad = t.user({ displayName: "Ahmad" });
    const budi = t.user({ displayName: "Budi" });
    await ahmad.profile.me();

    await budi.profile.update({ displayName: "Budi S", theme: "light", city: "depok" });

    expect(await ahmad.profile.me()).toMatchObject({
      displayName: "Ahmad",
      theme: "system",
      city: null,
    });
  });
});

describe("profile.public", () => {
  const t = useSeam1();

  it("only shows the display name, without email or Google photo", async () => {
    const ahmad = t.user({ id: "ahmad", displayName: "Ahmad", email: "ahmad@contoh.test" });
    await ahmad.profile.update({ city: "bogor" });

    const profile = await t.anonymous().profile.public({ id: "ahmad" });

    expect(profile).toEqual({ id: "ahmad", displayName: "Ahmad", badges: [] });
    expect(JSON.stringify(profile)).not.toContain("googleusercontent");
  });

  it("shows the latest display name after a change", async () => {
    const ahmad = t.user({ id: "ahmad", displayName: "Ahmad" });
    await ahmad.profile.update({ displayName: "Abu Hasan" });

    await expect(t.user().profile.public({ id: "ahmad" })).resolves.toEqual({
      id: "ahmad",
      displayName: "Abu Hasan",
      badges: [],
    });
  });

  it("rejects with NOT_FOUND when the User does not exist", async () => {
    await expect(t.anonymous().profile.public({ id: "missing" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
