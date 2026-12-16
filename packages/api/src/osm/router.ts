import { osmImports } from "@workspace/db";
import { desc } from "drizzle-orm";
import { z } from "zod";

import { publicProcedure } from "../procedures.ts";

/** ODbL-required attribution for Place data imported from OpenStreetMap (ADR 0002). */
export const OSM_ATTRIBUTION = {
  text: "© OpenStreetMap contributors",
  license: "ODbL 1.0",
  url: "https://www.openstreetmap.org/copyright",
} as const;

const AttributionSchema = z.object({
  text: z.string(),
  license: z.string(),
  url: z.url(),
  /** Time of the last OSM import (ISO), or null if never imported. */
  importedAt: z.iso.datetime().nullable(),
});

/** For the Place layer on the map, e.g. as `attribution` on the MapLibre GeoJSON source. */
const attribution = publicProcedure.output(AttributionSchema).handler(async ({ context }) => {
  const [last] = await context.db
    .select({ ranAt: osmImports.ranAt })
    .from(osmImports)
    .orderBy(desc(osmImports.ranAt))
    .limit(1);
  return { ...OSM_ATTRIBUTION, importedAt: last?.ranAt.toISOString() ?? null };
});

export const osmRouter = { attribution };
