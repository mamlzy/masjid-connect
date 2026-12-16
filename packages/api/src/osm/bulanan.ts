import { osmImports, type Db } from "@workspace/db";
import { desc, eq, like, or } from "drizzle-orm";

/** Ekstrak Indonesia penuh dari Geofabrik, sumber impor bulanan. */
export const SUMBER_EKSTRAK_INDONESIA =
  "https://download.geofabrik.de/asia/indonesia/indonesia-latest.osm.pbf";
const BERKAS_EKSTRAK_INDONESIA = "indonesia-latest.osm.pbf";

/** Jadwal: tanggal 1 setiap bulan pukul 02:00 WIB, saat pengunjung paling sepi. */
const JAM_IMPOR_WIB = 2;
const OFFSET_WIB_MS = 7 * 3_600_000;

/** Jeda sebelum mencoba lagi setelah impor gagal, supaya Geofabrik tidak dibanjiri. */
export const JEDA_COBA_ULANG_MS = 6 * 3_600_000;

/** Slot terbaru yang sudah lewat: tanggal 1 bulan ini (atau bulan lalu) pukul 02:00 WIB. */
function slotTerakhir(sekarang: Date): Date {
  const wib = new Date(sekarang.getTime() + OFFSET_WIB_MS);
  let slot = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), 1, JAM_IMPOR_WIB) - OFFSET_WIB_MS;
  if (slot > sekarang.getTime()) {
    slot = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth() - 1, 1, JAM_IMPOR_WIB) - OFFSET_WIB_MS;
  }
  return new Date(slot);
}

/** Waktu impor Indonesia penuh terakhir (unduhan Geofabrik atau berkas ekstrak yang sama). */
async function imporPenuhTerakhir(db: Db): Promise<Date | null> {
  const [baris] = await db
    .select({ waktu: osmImports.ranAt })
    .from(osmImports)
    .where(
      or(
        like(osmImports.source, `%/${BERKAS_EKSTRAK_INDONESIA}`),
        eq(osmImports.source, BERKAS_EKSTRAK_INDONESIA),
      ),
    )
    .orderBy(desc(osmImports.ranAt))
    .limit(1);
  return baris?.waktu ?? null;
}

/**
 * Apakah impor OSM bulanan perlu dijalankan sekarang: belum ada impor Indonesia penuh
 * sejak slot terakhir (database baru juga), dan percobaan gagal terakhir sudah cukup lama.
 * Slot yang terlewat saat server mati dikejar pada pemeriksaan berikutnya.
 */
export async function perluImporBulanan(
  db: Db,
  { sekarang, percobaanTerakhir }: { sekarang: Date; percobaanTerakhir: Date | null },
): Promise<boolean> {
  if (percobaanTerakhir && sekarang.getTime() - percobaanTerakhir.getTime() < JEDA_COBA_ULANG_MS) {
    return false;
  }
  const terakhir = await imporPenuhTerakhir(db);
  return !terakhir || terakhir < slotTerakhir(sekarang);
}
