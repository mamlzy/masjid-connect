/**
 * `pnpm osm:import`: download a Geofabrik extract, filter it with osmium, then import it into
 * the database (DATABASE_URL, or this worktree's dev database). See `--help`.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";

import { createDb, type Db } from "@workspace/db";
import { devDatabaseUrl, repoRoot } from "@workspace/db/dev";
import { sql } from "drizzle-orm";

import { syncArchivePhotos } from "../photo/archive.ts";
import { commonsHttp } from "../photo/commons.ts";
import { featureFromGeojsonLine } from "./geojson.ts";
import { importOsmPlaces, type OsmFeature } from "./import.ts";
import { INDONESIA_EXTRACT_SOURCE } from "./monthly.ts";

const HELP = `Usage: pnpm osm:import [options]

Without options: download the full Indonesia extract (~1.7 GB) from Geofabrik and import it.

  --region <name>     extract one region only: java, sumatra, kalimantan, sulawesi,
                      nusa-tenggara, maluku, papua (does not hide other Places)
  --file <path>       use an existing .osm.pbf file instead of downloading
  --partial           do not hide Places missing from the extract
  --redownload        download again even if the file is already cached
  --help              show this help

Needs osmium-tool on PATH, or Docker (the masjid-connect-osmium image is built automatically).`;

const GEOFABRIK = "https://download.geofabrik.de/asia/indonesia";
const REGIONS = [
  "java",
  "sumatra",
  "kalimantan",
  "sulawesi",
  "nusa-tenggara",
  "maluku",
  "papua",
] as const;
const IMAGE_OSMIUM = "masjid-connect-osmium";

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

const cache = join(repoRoot(), ".cache/osm");
mkdirSync(cache, { recursive: true });

// pnpm runs scripts from the package folder; INIT_CWD is the folder the command was typed in.
const pbf = options.file
  ? resolve(process.env.INIT_CWD ?? process.cwd(), options.file)
  : await downloadExtract(options.region);
if (!existsSync(pbf)) {
  console.error(`File not found: ${pbf}`);
  process.exit(1);
}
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

function extractUrl(region: string | undefined): string {
  return region ? `${GEOFABRIK}/${region}/${region}-latest.osm.pbf` : INDONESIA_EXTRACT_SOURCE;
}

async function downloadExtract(region: string | undefined): Promise<string> {
  const url = extractUrl(region);
  const target = join(cache, basename(url));
  if (existsSync(target) && !options.redownload) {
    console.log(`[osm] using ${target} (pass --redownload for the latest)`);
    return target;
  }
  console.log(`[osm] downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed for ${url}: HTTP ${res.status}`);
  const temporary = `${target}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(temporary));
  renameSync(temporary, target);
  return target;
}

/**
 * amenity=place_of_worship AND religion=muslim: tags-filter twice, because several
 * expressions in one tags-filter are joined with OR. Nodes referenced by ways are kept
 * (no -R) so area geometry can be assembled.
 */
function filterWithOsmium(pbfFile: string): string {
  const dir = dirname(pbfFile);
  const name = basename(pbfFile).replace(/\.osm\.pbf$/, "");
  const worship = `${name}.worship.osm.pbf`;
  const muslim = `${name}.muslim.osm.pbf`;
  const result = `${name}.muslim.geojsonseq`;
  const osmium = runOsmium(dir);
  console.log("[osm] filtering with osmium");
  osmium(["tags-filter", basename(pbfFile), "nwr/amenity=place_of_worship", "-o", worship]);
  osmium(["tags-filter", worship, "nwr/religion=muslim", "-o", muslim]);
  osmium(["export", muslim, "-f", "geojsonseq", "-a", "type,id", "-o", result]);
  return join(dir, result);
}

/** Local osmium when available, otherwise through Docker with `dir` mounted at /data. */
function runOsmium(dir: string): (args: string[]) => void {
  const local = spawnSync("osmium", ["--version"], { stdio: "ignore" }).status === 0;
  if (local) {
    return (args) =>
      execFileSync("osmium", [...args, "--overwrite"], { cwd: dir, stdio: "inherit" });
  }
  const hasImage =
    spawnSync("docker", ["image", "inspect", IMAGE_OSMIUM], { stdio: "ignore" }).status === 0;
  if (!hasImage) {
    console.log(`[osm] osmium not found; building Docker image ${IMAGE_OSMIUM}`);
    execFileSync("docker", ["build", "-t", IMAGE_OSMIUM, "-"], {
      input:
        "FROM debian:trixie-slim\n" +
        "RUN apt-get update && apt-get install -y --no-install-recommends osmium-tool" +
        " && rm -rf /var/lib/apt/lists/*\n",
      stdio: ["pipe", "inherit", "inherit"],
    });
  }
  const user = `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`;
  return (args) =>
    execFileSync(
      "docker",
      ["run", "--rm", "-u", user, "-v", `${dir}:/data`, "-w", "/data", IMAGE_OSMIUM].concat([
        "osmium",
        ...args,
        "--overwrite",
      ]),
      { stdio: "inherit" },
    );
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
