import { osmImports, type Db } from "@workspace/db";
import { desc, eq, like, or } from "drizzle-orm";

/** Ekstrak Indonesia penuh dari Geofabrik, sumber impor bulanan. */
export const INDONESIA_EXTRACT_SOURCE =
  "https://download.geofabrik.de/asia/indonesia/indonesia-latest.osm.pbf";
const INDONESIA_EXTRACT_FILE = "indonesia-latest.osm.pbf";

/** Jadwal: tanggal 1 setiap bulan pukul 02:00 WIB, saat pengunjung paling sepi. */
const IMPORT_HOUR_WIB = 2;
const OFFSET_WIB_MS = 7 * 3_600_000;

/** Jeda sebelum mencoba lagi setelah impor gagal, supaya Geofabrik tidak dibanjiri. */
export const RETRY_DELAY_MS = 6 * 3_600_000;

/** Slot terbaru yang sudah lewat: tanggal 1 bulan ini (atau bulan lalu) pukul 02:00 WIB. */
function lastSlot(now: Date): Date {
  const wib = new Date(now.getTime() + OFFSET_WIB_MS);
  let slot = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), 1, IMPORT_HOUR_WIB) - OFFSET_WIB_MS;
  if (slot > now.getTime()) {
    slot =
      Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth() - 1, 1, IMPORT_HOUR_WIB) - OFFSET_WIB_MS;
  }
  return new Date(slot);
}

/** Waktu impor Indonesia penuh terakhir (unduhan Geofabrik atau berkas ekstrak yang sama). */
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
 * Apakah impor OSM bulanan perlu dijalankan sekarang: belum ada impor Indonesia penuh
 * sejak slot terakhir (database baru juga), dan percobaan gagal terakhir sudah cukup lama.
 * Slot yang terlewat saat server mati dikejar pada pemeriksaan berikutnya.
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
