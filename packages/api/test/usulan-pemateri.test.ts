import type { Pola, WaktuKajian } from "@workspace/jadwal";
import { describe, expect, it } from "vitest";

import { fakePengguna } from "./support/fakes.ts";
import { useSeam1 } from "./support/seam1.ts";
import { tanamPemateri, tanamTempat } from "./support/tanam.ts";
import { createTestUser } from "./support/test-user.ts";

const kajianDasar: { judul: string; pola: Pola; waktu: WaktuKajian } = {
  judul: "Kajian Pekanan",
  pola: { kind: "weekly", days: ["wednesday"] },
  waktu: { kind: "fixed", time: "19:30" },
};

describe("kajian.usulkan: Pemateri", () => {
  const t = useSeam1();

  it("memakai Pemateri yang sudah ada dan mengusulkan Pemateri baru, sesuai urutan", async () => {
    const tempat = await tanamTempat(t.db);
    const ada = await tanamPemateri(t.db, {
      name: "Adi Hidayat",
      honorific: "Ustadz",
      aliases: ["UAH"],
    });

    await t.pengguna().kajian.usulkan({
      ...kajianDasar,
      tempatId: tempat.id,
      pemateri: [
        { baru: { nama: "Halimah Alaydrus", gelar: "Syaikhah", alias: ["Syaikhah Halimah"] } },
        { id: ada.id },
      ],
    });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    expect(detail.kajian[0]!.pemateri).toEqual([
      {
        id: expect.any(String),
        nama: "Halimah Alaydrus",
        gelar: "Syaikhah",
        gender: "female",
        status: "proposed",
      },
      { id: ada.id, nama: "Adi Hidayat", gelar: "Ustadz", gender: "male", status: "proposed" },
    ]);
  });

  it.each([
    ["Ustadz", "male"],
    ["Syaikh", "male"],
    ["Kyai", "male"],
    ["Habib", "male"],
    ["KH.", "male"],
    ["Ustadzah", "female"],
    ["Syaikhah", "female"],
    ["Nyai", "female"],
    ["Ustadzah Dr.", "female"],
  ] as const)("gelar %s menurunkan gender %s, isian gender diabaikan", async (gelar, gender) => {
    const tempat = await tanamTempat(t.db);
    const lawan = gender === "male" ? "female" : "male";

    await t.pengguna().kajian.usulkan({
      ...kajianDasar,
      tempatId: tempat.id,
      pemateri: [{ baru: { nama: "Fulan", gelar, gender: lawan } }],
    });

    const detail = await t.anonim().tempat.detail({ id: tempat.id });
    expect(detail.pemateri.map((p) => [p.gelar, p.gender, p.status])).toEqual([
      [gelar, gender, "proposed"],
    ]);
  });

  it.each([["Dr."], [undefined], ["Prof. Dr."]])(
    "gelar netral (%s) wajib disertai gender",
    async (gelar) => {
      const tempat = await tanamTempat(t.db);
      const pengguna = t.pengguna();

      await expect(
        pengguna.kajian.usulkan({
          ...kajianDasar,
          tempatId: tempat.id,
          pemateri: [{ baru: { nama: "Fulan", gelar } }],
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Pilih gender untuk Fulan" });

      await pengguna.kajian.usulkan({
        ...kajianDasar,
        tempatId: tempat.id,
        pemateri: [{ baru: { nama: "Fulan", gelar, gender: "female" } }],
      });
      const detail = await t.anonim().tempat.detail({ id: tempat.id });
      expect(detail.pemateri.map((p) => p.gender)).toEqual(["female"]);
    },
  );

  it("menolak Pemateri yang tidak dikenal", async () => {
    const tempat = await tanamTempat(t.db);
    await expect(
      t.pengguna().kajian.usulkan({
        ...kajianDasar,
        tempatId: tempat.id,
        pemateri: [{ id: "00000000-0000-4000-8000-000000000000" }],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Pemateri tidak ditemukan" });
  });
});

describe("pemateri.cari", () => {
  const t = useSeam1();

  it("menemukan Pemateri lewat nama atau alias, tanpa yang sudah digabung", async () => {
    const uah = await tanamPemateri(t.db, {
      name: "Adi Hidayat",
      honorific: "Ustadz",
      aliases: ["UAH", "Ustadz Adi"],
    });
    await tanamPemateri(t.db, { name: "Abdul Somad", honorific: "Ustadz", aliases: ["UAS"] });
    await tanamPemateri(t.db, { name: "Adi Hidayat Lc", mergedIntoId: uah.id });

    const ringkasUah = {
      id: uah.id,
      nama: "Adi Hidayat",
      gelar: "Ustadz",
      gender: "male",
      status: "proposed",
      alias: ["UAH", "Ustadz Adi"],
    };
    expect(await t.anonim().pemateri.cari({ q: "uah" })).toEqual([ringkasUah]);
    expect(await t.anonim().pemateri.cari({ q: "hidayat" })).toEqual([ringkasUah]);
    expect((await t.anonim().pemateri.cari({ q: "somad" })).map((p) => p.nama)).toEqual([
      "Abdul Somad",
    ]);
    expect(await t.anonim().pemateri.cari({ q: "zzz" })).toEqual([]);
  });

  it("toleran salah ketik dan tidak menampilkan Usulan akun Ditahan", async () => {
    await tanamPemateri(t.db, { name: "Khalid Basalamah", honorific: "Ustadz" });
    const ditahan = fakePengguna({ ditahan: true });
    await createTestUser(t.db, ditahan);
    await tanamPemateri(t.db, { name: "Khalid Palsu", proposerId: ditahan.id });

    expect((await t.anonim().pemateri.cari({ q: "basalamh" })).map((p) => p.nama)).toEqual([
      "Khalid Basalamah",
    ]);
    expect((await t.anonim().pemateri.cari({ q: "khalid" })).map((p) => p.nama)).toEqual([
      "Khalid Basalamah",
    ]);
  });

  it("Pemateri baru dari Usulan Kajian langsung bisa dicari lewat aliasnya", async () => {
    const tempat = await tanamTempat(t.db);
    await t.pengguna().kajian.usulkan({
      ...kajianDasar,
      tempatId: tempat.id,
      pemateri: [{ baru: { nama: "Khalid Basalamah", gelar: "Ustadz", alias: ["UKB"] } }],
    });

    expect(await t.anonim().pemateri.cari({ q: "ukb" })).toMatchObject([
      { nama: "Khalid Basalamah", gender: "male", status: "proposed" },
    ]);
  });
});
