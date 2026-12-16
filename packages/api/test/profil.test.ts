import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";

describe("profil.saya", () => {
  const t = useSeam1();

  it("mengembalikan null untuk pengunjung anonim", async () => {
    await expect(t.anonymous().profile.me()).resolves.toBeNull();
  });

  it("mengembalikan profil Pengguna yang sedang login", async () => {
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

describe("profil.ubah", () => {
  const t = useSeam1();

  it("menolak pengunjung anonim", async () => {
    await expect(t.anonymous().profile.update({ displayName: "Siapa" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("mengganti nama tampilan (spasi di tepi dibuang)", async () => {
    const me = t.user({ displayName: "Ahmad" });

    await me.profile.update({ displayName: "  Abu Hasan  " });

    expect(await me.profile.me()).toMatchObject({ displayName: "Abu Hasan" });
  });

  it("menolak nama tampilan kosong atau terlalu panjang", async () => {
    const me = t.user({ displayName: "Ahmad" });

    await expect(me.profile.update({ displayName: "   " })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(me.profile.update({ displayName: "a".repeat(41) })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(await me.profile.me()).toMatchObject({ displayName: "Ahmad" });
  });

  it("menyimpan preferensi tema, termasuk kembali mengikuti sistem", async () => {
    const me = t.user();

    await me.profile.update({ theme: "dark" });
    expect(await me.profile.me()).toMatchObject({ theme: "dark" });

    await me.profile.update({ theme: "system" });
    expect(await me.profile.me()).toMatchObject({ theme: "system" });
  });

  it("menyimpan kota pilihan dan bisa mengosongkannya", async () => {
    const me = t.user();

    await me.profile.update({ city: "bandung" });
    expect(await me.profile.me()).toMatchObject({ city: "bandung" });

    await me.profile.update({ city: null });
    expect(await me.profile.me()).toMatchObject({ city: null });
  });

  it("menolak tema atau kota yang tidak dikenal", async () => {
    const me = t.user();

    await expect(
      // @ts-expect-error -- not a Tema
      me.profile.update({ theme: "biru" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      // @ts-expect-error -- not a kota pilihan
      me.profile.update({ city: "surabaya" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("hanya mengubah profil sendiri", async () => {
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

describe("profil.publik", () => {
  const t = useSeam1();

  it("hanya menampilkan nama tampilan, tanpa email atau foto Google", async () => {
    const ahmad = t.user({ id: "ahmad", displayName: "Ahmad", email: "ahmad@contoh.test" });
    await ahmad.profile.update({ city: "bogor" });

    const profile = await t.anonymous().profile.public({ id: "ahmad" });

    expect(profile).toEqual({ id: "ahmad", displayName: "Ahmad", badges: [] });
    expect(JSON.stringify(profile)).not.toContain("googleusercontent");
  });

  it("menampilkan nama tampilan terbaru setelah diubah", async () => {
    const ahmad = t.user({ id: "ahmad", displayName: "Ahmad" });
    await ahmad.profile.update({ displayName: "Abu Hasan" });

    await expect(t.user().profile.public({ id: "ahmad" })).resolves.toEqual({
      id: "ahmad",
      displayName: "Abu Hasan",
      badges: [],
    });
  });

  it("menolak dengan NOT_FOUND bila Pengguna tidak ada", async () => {
    await expect(t.anonymous().profile.public({ id: "tidak-ada" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
