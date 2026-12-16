import { describe, expect, it } from "vitest";

import { importOsmPlaces } from "../src/osm/import.ts";
import { needsMonthlyImport, INDONESIA_EXTRACT_SOURCE } from "../src/osm/monthly.ts";
import { useSeam1 } from "./support/seam1.ts";

describe("monthly OSM import", () => {
  const t = useSeam1();

  const recordImport = (timing: string, source = INDONESIA_EXTRACT_SOURCE) =>
    importOsmPlaces(t.db, [], { now: new Date(timing), source, hideMissing: false });
  const needed = (now: string, lastAttempt: string | null = null) =>
    needsMonthlyImport(t.db, {
      now: new Date(now),
      lastAttempt: lastAttempt ? new Date(lastAttempt) : null,
    });

  it("runs right away on a database that was never imported (first deploy)", async () => {
    expect(await needed("2026-12-15T10:00:00+07:00")).toBe(true);
  });

  it("waits for the 1st of the next month, 02:00 WIB, after an import this month", async () => {
    await recordImport("2026-12-01T02:30:00+07:00");

    expect(await needed("2026-12-31T23:59:00+07:00")).toBe(false);
    expect(await needed("2027-01-01T01:59:00+07:00")).toBe(false);
    expect(await needed("2027-01-01T02:00:00+07:00")).toBe(true);
  });

  it("catches up when the slot passed while the server was down", async () => {
    await recordImport("2026-10-01T02:30:00+07:00");

    expect(await needed("2026-12-15T10:00:00+07:00")).toBe(true);
  });

  it("only counts full Indonesia imports, not one island or a local file", async () => {
    await recordImport(
      "2026-12-10T10:00:00+07:00",
      "https://download.geofabrik.de/asia/indonesia/java/java-latest.osm.pbf",
    );
    await recordImport("2026-12-11T10:00:00+07:00", "sumatra.osm.pbf");

    expect(await needed("2026-12-15T10:00:00+07:00")).toBe(true);
  });

  it("counts a manual run on a downloaded Indonesia extract", async () => {
    await recordImport("2026-12-10T10:00:00+07:00", "indonesia-latest.osm.pbf");

    expect(await needed("2026-12-15T10:00:00+07:00")).toBe(false);
  });

  it("waits 6 hours after a failed attempt before trying again", async () => {
    expect(await needed("2026-12-15T10:00:00+07:00", "2026-12-15T05:00:00+07:00")).toBe(false);
    expect(await needed("2026-12-15T11:00:00+07:00", "2026-12-15T05:00:00+07:00")).toBe(true);
  });
});
