import { seedSample } from "@workspace/db";
import { SAMPLE_PLACE } from "@workspace/db/samples";
import { describe, expect, it } from "vitest";

import { requireLogin, adminOnly, publicProcedure } from "../src/procedures.ts";
import { useSeam1 } from "./support/seam1.ts";

// A tiny router that only exists to observe what the harness injects.
const probe = {
  time: publicProcedure.handler(({ context }) => context.clock.now().toISOString()),
  me: requireLogin.handler(({ context }) => ({
    role: context.user.role,
    onHold: context.user.onHold,
  })),
  panelAdmin: adminOnly.handler(() => "ok"),
};

describe("seam 1 harness", () => {
  const t = useSeam1();

  it("menolak pengunjung anonim dari prosedur butuh login", async () => {
    await expect(t.anonymous(probe).me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("menyuntikkan sesi Pengguna palsu beserta atributnya", async () => {
    await expect(t.user({ onHold: true }, probe).me()).resolves.toEqual({
      role: "user",
      onHold: true,
    });
  });

  it("membedakan Pengguna biasa dan Admin untuk prosedur khusus Admin", async () => {
    await expect(t.user({}, probe).panelAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(t.admin({}, probe).panelAdmin()).resolves.toBe("ok");
    await expect(t.anonymous(probe).panelAdmin()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("memberi prosedur jam palsu yang bisa diatur dan dimajukan", async () => {
    const client = t.anonymous(probe);
    expect(await client.time()).toBe("2026-12-15T12:00:00.000Z");

    t.clock.set("2026-12-20T05:30:00+07:00");
    t.clock.advance(15 * 60_000);

    expect(await client.time()).toBe("2026-12-19T22:45:00.000Z");
  });

  describe("database bersih per test", () => {
    it("data dari satu test ...", async () => {
      await seedSample(t.db);
      await expect(t.anonymous().place.detail({ id: SAMPLE_PLACE.id })).resolves.toBeDefined();
    });

    it("... tidak terlihat di test berikutnya", async () => {
      await expect(t.anonymous().place.detail({ id: SAMPLE_PLACE.id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(await t.anonymous(probe).time()).toBe("2026-12-15T12:00:00.000Z");
    });
  });
});
