import { osmImports, type Db } from "@workspace/db";
import { desc, eq, like, or } from "drizzle-orm";

/** The full Indonesia extract from Geofabrik, source of the monthly import. */
export const INDONESIA_EXTRACT_SOURCE =
  "https://download.geofabrik.de/asia/indonesia/indonesia-latest.osm.pbf";
const INDONESIA_EXTRACT_FILE = "indonesia-latest.osm.pbf";

/** Schedule: the 1st of every month at 02:00 WIB, when traffic is lowest. */
const IMPORT_HOUR_WIB = 2;
const OFFSET_WIB_MS = 7 * 3_600_000;

/** Delay before retrying after a failed import, so Geofabrik is not flooded. */
export const RETRY_DELAY_MS = 6 * 3_600_000;

/** The latest past slot: the 1st of this month (or last month) at 02:00 WIB. */
function lastSlot(now: Date): Date {
  const wib = new Date(now.getTime() + OFFSET_WIB_MS);
  let slot = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), 1, IMPORT_HOUR_WIB) - OFFSET_WIB_MS;
  if (slot > now.getTime()) {
    slot =
      Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth() - 1, 1, IMPORT_HOUR_WIB) - OFFSET_WIB_MS;
  }
  return new Date(slot);
}

/** Time of the last full Indonesia import (Geofabrik download or the same extract file). */
async function lastFullImport(db: Db): Promise<Date | null> {
  const [line] = await db
    .select({ ranAt: osmImports.ranAt })
    .from(osmImports)
    .where(
      or(
        like(osmImports.source, `%/${INDONESIA_EXTRACT_FILE}`),
        eq(osmImports.source, INDONESIA_EXTRACT_FILE),
      ),
    )
    .orderBy(desc(osmImports.ranAt))
    .limit(1);
  return line?.ranAt ?? null;
}

/**
 * Whether the monthly OSM import should run now: there has been no full Indonesia import
 * since the last slot (a new database included), and the last failed attempt was long
 * enough ago. A slot missed while the server was down is caught up on the next check.
 */
export async function needsMonthlyImport(
  db: Db,
  { now, lastAttempt }: { now: Date; lastAttempt: Date | null },
): Promise<boolean> {
  if (lastAttempt && now.getTime() - lastAttempt.getTime() < RETRY_DELAY_MS) {
    return false;
  }
  const last = await lastFullImport(db);
  return !last || last < lastSlot(now);
}
