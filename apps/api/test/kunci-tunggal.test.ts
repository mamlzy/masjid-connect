import { createTestDatabase, type TestDatabase } from "@workspace/db/dev";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { checkMonthlyImport } from "../src/impor-bulanan.ts";
import { withSingleLock } from "../src/kunci-tunggal.ts";

let database: TestDatabase;
beforeAll(async () => {
  database = await createTestDatabase(inject("templateDb"));
});
afterAll(() => database.dispose());

/** A job that only finishes when the test says so. */
function held() {
  let release!: () => void;
  const done = new Promise<void>((resolve) => (release = resolve));
  return { done, release };
}

describe("denganKunciTunggal", () => {
  it("runs a job in only one process at a time, and frees the lock afterwards", async () => {
    const pool = database.db.$client;
    const first = held();
    const alreadyStarted = held();
    const running = withSingleLock(pool, 4242, () => {
      alreadyStarted.release();
      return first.done.then(() => "pertama");
    });
    await alreadyStarted.done;

    // Another API container (e.g. during a rolling deploy) tries the same job.
    await expect(withSingleLock(pool, 4242, async () => "kedua")).resolves.toEqual({
      ran: false,
    });

    first.release();
    await expect(running).resolves.toEqual({ ran: true, result: "pertama" });
    await expect(withSingleLock(pool, 4242, async () => "ketiga")).resolves.toEqual({
      ran: true,
      result: "ketiga",
    });
  });

  it("frees the lock when the job throws", async () => {
    const pool = database.db.$client;
    await expect(
      withSingleLock(pool, 4343, async () => {
        throw new Error("failed");
      }),
    ).rejects.toThrow("failed");
    await expect(withSingleLock(pool, 4343, async () => 1)).resolves.toEqual({
      ran: true,
      result: 1,
    });
  });
});

describe("cekImporBulanan", () => {
  it("starts the import on a never-imported database, once, and backs off after a failure", async () => {
    let count = 0;
    const state = { lastAttempt: null as Date | null };
    const deps = {
      db: database.db,
      now: () => new Date("2026-12-15T10:00:00+07:00"),
      runImport: async () => {
        count++;
        throw new Error("Geofabrik tidak bisa dihubungi");
      },
    };

    await checkMonthlyImport(deps, state);
    expect(count).toBe(1);

    // Failed: the next checks within 6 hours do nothing.
    await checkMonthlyImport(deps, state);
    expect(count).toBe(1);
  });
});
