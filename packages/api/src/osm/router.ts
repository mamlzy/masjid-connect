import { osmImports } from "@workspace/db";
import { desc } from "drizzle-orm";
import { z } from "zod";

import { publik } from "../procedures.ts";

/** Atribusi wajib ODbL untuk data Tempat hasil impor OpenStreetMap (ADR 0002). */
export const ATRIBUSI_OSM = {
  teks: "© OpenStreetMap contributors",
  lisensi: "ODbL 1.0",
  url: "https://www.openstreetmap.org/copyright",
} as const;

const AtribusiSchema = z.object({
  teks: z.string(),
  lisensi: z.string(),
  url: z.url(),
  /** Waktu impor OSM terakhir (ISO), atau null bila belum pernah diimpor. */
  diimporPada: z.iso.datetime().nullable(),
});

/** Untuk layer Tempat di peta, misal sebagai `attribution` pada source GeoJSON MapLibre. */
const atribusi = publik.output(AtribusiSchema).handler(async ({ context }) => {
  const [terakhir] = await context.db
    .select({ waktu: osmImports.ranAt })
    .from(osmImports)
    .orderBy(desc(osmImports.ranAt))
    .limit(1);
  return { ...ATRIBUSI_OSM, diimporPada: terakhir?.waktu.toISOString() ?? null };
});

export const osmRouter = { atribusi };
