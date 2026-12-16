import { createTestDatabase, type TestDatabase } from "@workspace/db/dev";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { cekImporBulanan } from "../src/impor-bulanan.ts";
import { denganKunciTunggal } from "../src/kunci-tunggal.ts";

let database: TestDatabase;
beforeAll(async () => {
  database = await createTestDatabase(inject("templateDb"));
});
afterAll(() => database.dispose());

/** A job that only finishes when the test says so. */
function tertahan() {
  let lepas!: () => void;
  const selesai = new Promise<void>((resolve) => (lepas = resolve));
  return { selesai, lepas };
}

describe("denganKunciTunggal", () => {
  it("runs a job in only one process at a time, and frees the lock afterwards", async () => {
    const pool = database.db.$client;
    const pertama = tertahan();
    const sudahMulai = tertahan();
    const berjalan = denganKunciTunggal(pool, 4242, () => {
      sudahMulai.lepas();
      return pertama.selesai.then(() => "pertama");
    });
    await sudahMulai.selesai;

    // Another API container (e.g. during a rolling deploy) tries the same job.
    await expect(denganKunciTunggal(pool, 4242, async () => "kedua")).resolves.toEqual({
      jalan: false,
    });

    pertama.lepas();
    await expect(berjalan).resolves.toEqual({ jalan: true, hasil: "pertama" });
    await expect(denganKunciTunggal(pool, 4242, async () => "ketiga")).resolves.toEqual({
      jalan: true,
      hasil: "ketiga",
    });
  });

  it("frees the lock when the job throws", async () => {
    const pool = database.db.$client;
    await expect(
      denganKunciTunggal(pool, 4343, async () => {
        throw new Error("failed");
      }),
    ).rejects.toThrow("failed");
    await expect(denganKunciTunggal(pool, 4343, async () => 1)).resolves.toEqual({
      jalan: true,
      hasil: 1,
    });
  });
});

describe("cekImporBulanan", () => {
  it("starts the import on a never-imported database, once, and backs off after a failure", async () => {
    let jumlah = 0;
    const state = { percobaanTerakhir: null as Date | null };
    const deps = {
      db: database.db,
      sekarang: () => new Date("2026-12-15T10:00:00+07:00"),
      jalankanImpor: async () => {
        jumlah++;
        throw new Error("Geofabrik tidak bisa dihubungi");
      },
    };

    await cekImporBulanan(deps, state);
    expect(jumlah).toBe(1);

    // Failed: the next checks within 6 hours do nothing.
    await cekImporBulanan(deps, state);
    expect(jumlah).toBe(1);
  });
});
