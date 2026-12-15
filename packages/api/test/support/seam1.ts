import { createRouterClient, type AnyRouter, type RouterClient } from "@orpc/server";
import type { Db } from "@workspace/db";
import { createTestDatabase, truncateAll, type TestDatabase } from "@workspace/db/dev";
import { afterAll, afterEach, beforeAll, beforeEach, inject } from "vitest";

import type { AppContext, Pengguna } from "../../src/context.ts";
import { router as appRouter, type AppRouter } from "../../src/router.ts";
import { FakeClock, FakePhotoStorage, FakePushSender, fakeAdmin, fakePengguna } from "./fakes.ts";
import { createTestUser } from "./test-user.ts";

export interface Seam1Options {
  /** Empty all tables and reset the fakes before every test (default: true). */
  resetBetweenTests?: boolean;
}

/**
 * Seam 1 harness: call the oRPC router in-process against a real Postgres.
 *
 * Call once at the top of a test file (or describe). The file gets its own fresh,
 * migrated database; with `resetBetweenTests` (the default) every test also starts
 * from empty tables, a clock at DEFAULT_NOW and empty fakes.
 *
 *   const t = useSeam1();
 *   await t.anonim().tempat.detail({ id });
 *   await t.pengguna({ dibuatPada: ... }).kajian.usulkan(...)
 *   t.clock.advance(60 * 60_000);
 */
export function useSeam1(options: Seam1Options = {}) {
  const { resetBetweenTests = true } = options;
  let database: TestDatabase | undefined;

  const harness = {
    clock: new FakeClock(),
    photoStorage: new FakePhotoStorage(),
    pushSender: new FakePushSender(),

    /** The test database. Use it to arrange data; assert through procedures. */
    get db(): Db {
      if (!database) throw new Error("useSeam1: database is only ready inside tests/hooks");
      return database.db;
    },

    /** Context for one session. Built per call, so clock and fakes stay live. */
    context(pengguna: Pengguna | null): AppContext {
      return {
        db: harness.db,
        clock: harness.clock,
        pengguna,
        photoStorage: harness.photoStorage,
        pushSender: harness.pushSender,
      };
    },

    /** Router client acting as `pengguna` (null = anonim). Its row is inserted on first call. */
    as<R extends AnyRouter = AppRouter>(pengguna: Pengguna | null, router?: R): RouterClient<R> {
      // Any router built from our procedure builders takes AppContext.
      const client = createRouterClient((router ?? appRouter) as AppRouter, {
        context: async () => {
          if (pengguna) await createTestUser(harness.db, pengguna);
          return harness.context(pengguna);
        },
      });
      return client as unknown as RouterClient<R>;
    },

    anonim<R extends AnyRouter = AppRouter>(router?: R) {
      return harness.as<R>(null, router);
    },

    /** A fresh Pengguna each call unless `overrides.id` is given. */
    pengguna<R extends AnyRouter = AppRouter>(overrides?: Partial<Pengguna>, router?: R) {
      return harness.as<R>(fakePengguna(overrides), router);
    },

    admin<R extends AnyRouter = AppRouter>(overrides?: Partial<Pengguna>, router?: R) {
      return harness.as<R>(fakeAdmin(overrides), router);
    },
  };

  // pg warns once per process when a query is sent on a client that is still busy
  // (e.g. Promise.all on one transaction). Fail the test that caused it.
  const peringatanQueryBertumpuk: Error[] = [];
  const catatPeringatan = (w: Error) => {
    if (w.message.includes("already executing a query")) peringatanQueryBertumpuk.push(w);
  };

  beforeAll(async () => {
    process.on("warning", catatPeringatan);
    database = await createTestDatabase(inject("templateDb"));
  });

  afterEach(() => {
    const w = peringatanQueryBertumpuk.splice(0);
    if (w.length > 0) {
      throw new Error("pg: query sent on a busy client (run queries on one tx sequentially)");
    }
  });

  afterAll(async () => {
    process.off("warning", catatPeringatan);
    await database?.dispose();
  });

  if (resetBetweenTests) {
    beforeEach(async () => {
      await truncateAll(harness.db);
      harness.clock = new FakeClock();
      harness.photoStorage = new FakePhotoStorage();
      harness.pushSender = new FakePushSender();
    });
  }

  return harness;
}
