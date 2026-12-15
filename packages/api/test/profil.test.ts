import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";

describe("profil.saya", () => {
  const t = useSeam1();

  it("mengembalikan null untuk pengunjung anonim", async () => {
    await expect(t.anonim().profil.saya()).resolves.toBeNull();
  });

  it("mengembalikan profil Pengguna yang sedang login", async () => {
    const profil = await t
      .pengguna({
        id: "ahmad",
        email: "ahmad@contoh.test",
        namaTampilan: "Ahmad",
        dibuatPada: new Date("2026-12-14T08:00:00+07:00"),
      })
      .profil.saya();

    expect(profil).toEqual({
      id: "ahmad",
      email: "ahmad@contoh.test",
      namaTampilan: "Ahmad",
      peran: "pengguna",
      tema: "sistem",
      kota: null,
      dibuatPada: "2026-12-14T01:00:00.000Z",
    });
  });
});

describe("profil.ubah", () => {
  const t = useSeam1();

  it("menolak pengunjung anonim", async () => {
    await expect(t.anonim().profil.ubah({ namaTampilan: "Siapa" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("mengganti nama tampilan (spasi di tepi dibuang)", async () => {
    const saya = t.pengguna({ namaTampilan: "Ahmad" });

    await saya.profil.ubah({ namaTampilan: "  Abu Hasan  " });

    expect(await saya.profil.saya()).toMatchObject({ namaTampilan: "Abu Hasan" });
  });

  it("menolak nama tampilan kosong atau terlalu panjang", async () => {
    const saya = t.pengguna({ namaTampilan: "Ahmad" });

    await expect(saya.profil.ubah({ namaTampilan: "   " })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(saya.profil.ubah({ namaTampilan: "a".repeat(41) })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(await saya.profil.saya()).toMatchObject({ namaTampilan: "Ahmad" });
  });

  it("menyimpan preferensi tema, termasuk kembali mengikuti sistem", async () => {
    const saya = t.pengguna();

    await saya.profil.ubah({ tema: "gelap" });
    expect(await saya.profil.saya()).toMatchObject({ tema: "gelap" });

    await saya.profil.ubah({ tema: "sistem" });
    expect(await saya.profil.saya()).toMatchObject({ tema: "sistem" });
  });

  it("menyimpan kota pilihan dan bisa mengosongkannya", async () => {
    const saya = t.pengguna();

    await saya.profil.ubah({ kota: "bandung" });
    expect(await saya.profil.saya()).toMatchObject({ kota: "bandung" });

    await saya.profil.ubah({ kota: null });
    expect(await saya.profil.saya()).toMatchObject({ kota: null });
  });

  it("menolak tema atau kota yang tidak dikenal", async () => {
    const saya = t.pengguna();

    await expect(
      // @ts-expect-error -- not a Tema
      saya.profil.ubah({ tema: "biru" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      // @ts-expect-error -- not a kota pilihan
      saya.profil.ubah({ kota: "surabaya" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("hanya mengubah profil sendiri", async () => {
    const ahmad = t.pengguna({ namaTampilan: "Ahmad" });
    const budi = t.pengguna({ namaTampilan: "Budi" });
    await ahmad.profil.saya();

    await budi.profil.ubah({ namaTampilan: "Budi S", tema: "terang", kota: "depok" });

    expect(await ahmad.profil.saya()).toMatchObject({
      namaTampilan: "Ahmad",
      tema: "sistem",
      kota: null,
    });
  });
});

describe("profil.publik", () => {
  const t = useSeam1();

  it("hanya menampilkan nama tampilan, tanpa email atau foto Google", async () => {
    const ahmad = t.pengguna({ id: "ahmad", namaTampilan: "Ahmad", email: "ahmad@contoh.test" });
    await ahmad.profil.ubah({ kota: "bogor" });

    const profil = await t.anonim().profil.publik({ id: "ahmad" });

    expect(profil).toEqual({ id: "ahmad", namaTampilan: "Ahmad", lencana: [] });
    expect(JSON.stringify(profil)).not.toContain("googleusercontent");
  });

  it("menampilkan nama tampilan terbaru setelah diubah", async () => {
    const ahmad = t.pengguna({ id: "ahmad", namaTampilan: "Ahmad" });
    await ahmad.profil.ubah({ namaTampilan: "Abu Hasan" });

    await expect(t.pengguna().profil.publik({ id: "ahmad" })).resolves.toEqual({
      id: "ahmad",
      namaTampilan: "Abu Hasan",
      lencana: [],
    });
  });

  it("menolak dengan NOT_FOUND bila Pengguna tidak ada", async () => {
    await expect(t.anonim().profil.publik({ id: "tidak-ada" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
