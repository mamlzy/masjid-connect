/**
 * `pnpm osm:import`: download a Geofabrik extract, filter it with osmium, then import it into
 * the database (DATABASE_URL, or this worktree's dev database). See `--help`.
 */
import { createReadStream, existsSync } from "node:fs";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";

import { createDb, type Db } from "@workspace/db";
import { devDatabaseUrl, repoRoot } from "@workspace/db/dev";
import { sql } from "drizzle-orm";

import { syncArchivePhotos } from "../photo/archive.ts";
import { commonsHttp } from "../photo/commons.ts";
import { extractUrl, findExtract, osmiumFor } from "./extract.ts";
import { featureFromGeojsonLine } from "./geojson.ts";
import { importOsmPlaces, type OsmFeature } from "./import.ts";

const HELP = `Usage: pnpm osm:import [options]

Without options: download the full Indonesia extract (~1.7 GB) from Geofabrik and import it.

  --region <name>     extract one region only: java, sumatra, kalimantan, sulawesi,
                      nusa-tenggara, maluku, papua (does not hide other Places)
  --file <path>       use an existing .osm.pbf file instead of downloading
  --partial           do not hide Places missing from the extract
  --redownload        download again even if the file is already cached
  --help              show this help

Needs osmium-tool on PATH, or Docker (the masjid-connect-osmium image is built automatically).`;

const REGIONS = [
  "java",
  "sumatra",
  "kalimantan",
  "sulawesi",
  "nusa-tenggara",
  "maluku",
  "papua",
] as const;

/** Boxes (west longitude, south latitude, east longitude, north latitude) for the check report. */
const CHECK_AREAS = {
  Jabodetabek: [106.48, -6.8, 107.18, -6.08],
  "Bandung Raya": [107.4, -7.1, 107.85, -6.78],
} as const;

const { values: options } = parseArgs({
  options: {
    region: { type: "string" },
    file: { type: "string" },
    partial: { type: "boolean", default: false },
    redownload: { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

if (options.help) {
  console.log(HELP);
  process.exit(0);
}
if (options.region && !(REGIONS as readonly string[]).includes(options.region)) {
  console.error(`Unknown region: ${options.region}\n\n${HELP}`);
  process.exit(1);
}

// Like the db CLI: read the API .env so both target the same database.
const envApi = join(repoRoot(), "apps/api/.env");
if (existsSync(envApi)) process.loadEnvFile(envApi);

const pbf = await findExtract(options);
const geojsonseq = filterWithOsmium(pbf);

const features: OsmFeature[] = [];
const lines = createInterface({ input: createReadStream(geojsonseq), crlfDelay: Infinity });
for await (const line of lines) {
  const f = featureFromGeojsonLine(line);
  if (f) features.push(f);
}
console.log(`[osm] ${features.length} features from ${basename(geojsonseq)}`);

const db = createDb(devDatabaseUrl());
try {
  const start = performance.now();
  const result = await importOsmPlaces(db, features, {
    now: new Date(),
    source: options.file ? basename(pbf) : extractUrl(options.region),
    hideMissing: !options.partial && !options.region,
  });
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  console.log(`[osm] import finished in ${seconds} s:`, result);
  await reportCheckAreas(db);
  console.log("[osm] looking up Archive Photos on Wikimedia Commons");
  console.log(
    "[osm] Archive Photos:",
    await syncArchivePhotos(db, commonsHttp(), { now: new Date() }),
  );
} finally {
  await db.$client.end();
}

/**
 * amenity=place_of_worship AND religion=muslim: tags-filter twice, because several
 * expressions in one tags-filter are joined with OR. Nodes referenced by ways are kept
 * (no -R) so area geometry can be assembled.
 */
function filterWithOsmium(pbfFile: string): string {
  const osmium = osmiumFor(pbfFile);
  const worship = osmium.output("worship.osm.pbf");
  const muslim = osmium.output("muslim.osm.pbf");
  const result = osmium.output("muslim.geojsonseq");
  console.log("[osm] filtering with osmium");
  osmium.run(["tags-filter", pbfFile, "nwr/amenity=place_of_worship", "-o", worship]);
  osmium.run(["tags-filter", worship, "nwr/religion=muslim", "-o", muslim]);
  osmium.run(["export", muslim, "-f", "geojsonseq", "-a", "type,id", "-o", result]);
  return result;
}

/** Summary of visible Places in the check areas, for a manual look after an import. */
async function reportCheckAreas(connection: Db) {
  for (const [name, [west, south, east, north]] of Object.entries(CHECK_AREAS)) {
    const inArea = sql`not hidden and osm_id is not null
      and location && st_makeenvelope(${west}, ${south}, ${east}, ${north}, 4326)`;
    const count = await connection.execute<{ kind: string; time_zone: string; count: number }>(
      sql`select kind, time_zone, count(*)::int as count from places
          where ${inArea} group by kind, time_zone order by kind`,
    );
    const sample = await connection.execute<{
      name: string;
      kind: string;
      commons_ref: string;
    }>(
      sql`select name, kind, commons_ref from places
          where ${inArea} and commons_ref is not null order by name limit 5`,
    );
    console.log(`\n[osm] ${name}`);
    console.table(count.rows);
    console.log("Samples with a Commons reference:");
    console.table(sample.rows);
  }
}
