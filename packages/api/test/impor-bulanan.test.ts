import { describe, expect, it } from "vitest";

import { perluImporBulanan, SUMBER_EKSTRAK_INDONESIA } from "../src/osm/bulanan.ts";
import { imporTempatOsm } from "../src/osm/impor.ts";
import { useSeam1 } from "./support/seam1.ts";

describe("impor OSM bulanan", () => {
  const t = useSeam1();

  const catatImpor = (waktu: string, sumber = SUMBER_EKSTRAK_INDONESIA) =>
    imporTempatOsm(t.db, [], { waktu: new Date(waktu), sumber, sembunyikanYangHilang: false });
  const perlu = (sekarang: string, percobaanTerakhir: string | null = null) =>
    perluImporBulanan(t.db, {
      sekarang: new Date(sekarang),
      percobaanTerakhir: percobaanTerakhir ? new Date(percobaanTerakhir) : null,
    });

  it("runs right away on a database that was never imported (first deploy)", async () => {
    expect(await perlu("2026-12-15T10:00:00+07:00")).toBe(true);
  });

  it("waits for the 1st of the next month, 02:00 WIB, after an import this month", async () => {
    await catatImpor("2026-12-01T02:30:00+07:00");

    expect(await perlu("2026-12-31T23:59:00+07:00")).toBe(false);
    expect(await perlu("2027-01-01T01:59:00+07:00")).toBe(false);
    expect(await perlu("2027-01-01T02:00:00+07:00")).toBe(true);
  });

  it("catches up when the slot passed while the server was down", async () => {
    await catatImpor("2026-10-01T02:30:00+07:00");

    expect(await perlu("2026-12-15T10:00:00+07:00")).toBe(true);
  });

  it("only counts full Indonesia imports, not one island or a local file", async () => {
    await catatImpor(
      "2026-12-10T10:00:00+07:00",
      "https://download.geofabrik.de/asia/indonesia/java/java-latest.osm.pbf",
    );
    await catatImpor("2026-12-11T10:00:00+07:00", "sumatra.osm.pbf");

    expect(await perlu("2026-12-15T10:00:00+07:00")).toBe(true);
  });

  it("counts a manual run on a downloaded Indonesia extract", async () => {
    await catatImpor("2026-12-10T10:00:00+07:00", "indonesia-latest.osm.pbf");

    expect(await perlu("2026-12-15T10:00:00+07:00")).toBe(false);
  });

  it("waits 6 hours after a failed attempt before trying again", async () => {
    expect(await perlu("2026-12-15T10:00:00+07:00", "2026-12-15T05:00:00+07:00")).toBe(false);
    expect(await perlu("2026-12-15T11:00:00+07:00", "2026-12-15T05:00:00+07:00")).toBe(true);
  });
});
