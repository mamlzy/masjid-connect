import { describe, expect, it } from "vitest";

import { useSeam1 } from "./support/seam1.ts";
import { tanamTempat } from "./support/tanam.ts";

// Jam test default: Selasa 2026-12-15 19:00 WIB.

const JAM = 60 * 60_000;

/** Usulan Kajian Sekali ke-`i`, tanggalnya berbeda-beda supaya tidak dianggap duplikat. */
function kajianKe(
  tempatId: string,
  i: number,
  pemateri: { baru: { nama: string; gelar: string } }[] = [],
) {
  const tanggal = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
  return {
    tempatId,
    judul: `Kajian ${i}`,
    pola: { kind: "one_off" as const, date: tanggal },
    waktu: { kind: "fixed" as const, time: "19:30" },
    pemateri,
  };
}

describe("batas Usulan harian", () => {
  const t = useSeam1();

  it("20 Usulan per hari; yang ke-21 ditolak dengan pesan jelas, lalu dibuka lagi setelah 24 jam", async () => {
    const tempat = await tanamTempat(t.db);
    const pengguna = t.pengguna();

    for (let i = 0; i < 20; i++) await pengguna.kajian.usulkan(kajianKe(tempat.id, i));
    expect(await pengguna.usulan.jatah()).toEqual({
      batas: 20,
      terpakai: 20,
      sisa: 0,
      akunBaru: false,
    });

    await expect(pengguna.kajian.usulkan(kajianKe(tempat.id, 20))).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Batas 20 Usulan per hari sudah tercapai. Coba lagi besok.",
    });

    // Pengguna lain tidak terpengaruh.
    await t.pengguna().kajian.usulkan(kajianKe(tempat.id, 21));

    t.clock.advance(24 * JAM);
    expect((await pengguna.kajian.usulkan(kajianKe(tempat.id, 22))).hasil).toBe("dibuat");
  });

  it("Pemateri baru ikut dihitung sebagai Usulan, dan Usulan yang melampaui batas tidak disimpan sebagian", async () => {
    const tempat = await tanamTempat(t.db);
    const pengguna = t.pengguna();
    for (let i = 0; i < 18; i++) await pengguna.kajian.usulkan(kajianKe(tempat.id, i));

    const duaPemateri = [
      { baru: { nama: "Fulan", gelar: "Ustadz" } },
      { baru: { nama: "Fulanah", gelar: "Ustadzah" } },
    ];
    await expect(
      pengguna.kajian.usulkan(kajianKe(tempat.id, 18, duaPemateri)),
    ).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    expect(await t.anonim().pemateri.cari({ q: "fulan" })).toEqual([]);

    await pengguna.kajian.usulkan(kajianKe(tempat.id, 18, duaPemateri.slice(0, 1)));
    expect(await pengguna.usulan.jatah()).toMatchObject({ terpakai: 20, sisa: 0 });
  });

  it("akun berumur kurang dari 24 jam dibatasi 5 Usulan per hari", async () => {
    const tempat = await tanamTempat(t.db);
    const baru = t.pengguna({ dibuatPada: new Date(t.clock.now().getTime() - 2 * JAM) });

    for (let i = 0; i < 5; i++) await baru.kajian.usulkan(kajianKe(tempat.id, i));
    expect(await baru.usulan.jatah()).toEqual({ batas: 5, terpakai: 5, sisa: 0, akunBaru: true });
    await expect(baru.kajian.usulkan(kajianKe(tempat.id, 5))).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Akun baru dibatasi 5 Usulan per hari. Coba lagi besok.",
    });

    // Setelah akun berumur 24 jam, batasnya 20 (Usulan sebelumnya tetap terhitung).
    t.clock.advance(22 * JAM);
    expect(await baru.usulan.jatah()).toEqual({
      batas: 20,
      terpakai: 5,
      sisa: 15,
      akunBaru: false,
    });
    expect((await baru.kajian.usulkan(kajianKe(tempat.id, 5))).hasil).toBe("dibuat");
  });

  it("jawaban duplikat tidak memakai jatah", async () => {
    const tempat = await tanamTempat(t.db);
    const pengguna = t.pengguna();
    await t.pengguna().kajian.usulkan(kajianKe(tempat.id, 0));

    expect((await pengguna.kajian.usulkan(kajianKe(tempat.id, 0))).hasil).toBe("duplikat");
    expect(await pengguna.usulan.jatah()).toMatchObject({ terpakai: 0, sisa: 20 });
  });
});
