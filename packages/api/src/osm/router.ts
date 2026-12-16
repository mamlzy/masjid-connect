import { osmImports } from "@workspace/db";
import { desc } from "drizzle-orm";
import { z } from "zod";

import { publicProcedure } from "../procedures.ts";

/** Atribusi wajib ODbL untuk data Tempat hasil impor OpenStreetMap (ADR 0002). */
export const OSM_ATTRIBUTION = {
  text: "© OpenStreetMap contributors",
  license: "ODbL 1.0",
  url: "https://www.openstreetmap.org/copyright",
} as const;

const AttributionSchema = z.object({
  text: z.string(),
  license: z.string(),
  url: z.url(),
  /** Waktu impor OSM terakhir (ISO), atau null bila belum pernah diimpor. */
  importedAt: z.iso.datetime().nullable(),
});

/** Untuk layer Tempat di peta, misal sebagai `attribution` pada source GeoJSON MapLibre. */
const attribution = publicProcedure.output(AttributionSchema).handler(async ({ context }) => {
  const [last] = await context.db
    .select({ ranAt: osmImports.ranAt })
    .from(osmImports)
    .orderBy(desc(osmImports.ranAt))
    .limit(1);
  return { ...OSM_ATTRIBUTION, importedAt: last?.ranAt.toISOString() ?? null };
});

export const osmRouter = { attribution };
