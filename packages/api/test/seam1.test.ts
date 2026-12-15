import { seedContoh } from "@workspace/db";
import { TEMPAT_CONTOH } from "@workspace/db/contoh";
import { describe, expect, it } from "vitest";

import { butuhLogin, khususAdmin, publik } from "../src/procedures.ts";
import { useSeam1 } from "./support/seam1.ts";

// A tiny router that only exists to observe what the harness injects.
const probe = {
  jam: publik.handler(({ context }) => context.clock.now().toISOString()),
  saya: butuhLogin.handler(({ context }) => ({
    peran: context.pengguna.peran,
    ditahan: context.pengguna.ditahan,
  })),
  panelAdmin: khususAdmin.handler(() => "ok"),
};

describe("seam 1 harness", () => {
  const t = useSeam1();

  it("menolak pengunjung anonim dari prosedur butuh login", async () => {
    await expect(t.anonim(probe).saya()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("menyuntikkan sesi Pengguna palsu beserta atributnya", async () => {
    await expect(t.pengguna({ ditahan: true }, probe).saya()).resolves.toEqual({
      peran: "pengguna",
      ditahan: true,
    });
  });

  it("membedakan Pengguna biasa dan Admin untuk prosedur khusus Admin", async () => {
    await expect(t.pengguna({}, probe).panelAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(t.admin({}, probe).panelAdmin()).resolves.toBe("ok");
    await expect(t.anonim(probe).panelAdmin()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("memberi prosedur jam palsu yang bisa diatur dan dimajukan", async () => {
    const client = t.anonim(probe);
    expect(await client.jam()).toBe("2026-12-15T12:00:00.000Z");

    t.clock.set("2026-12-20T05:30:00+07:00");
    t.clock.advance(15 * 60_000);

    expect(await client.jam()).toBe("2026-12-19T22:45:00.000Z");
  });

  describe("database bersih per test", () => {
    it("data dari satu test ...", async () => {
      await seedContoh(t.db);
      await expect(t.anonim().tempat.detail({ id: TEMPAT_CONTOH.id })).resolves.toBeDefined();
    });

    it("... tidak terlihat di test berikutnya", async () => {
      await expect(t.anonim().tempat.detail({ id: TEMPAT_CONTOH.id })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(await t.anonim(probe).jam()).toBe("2026-12-15T12:00:00.000Z");
    });
  });
});
