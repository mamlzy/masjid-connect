/**
 * `pnpm osm:impor`: unduh ekstrak Geofabrik, saring dengan osmium, lalu impor ke
 * database (DATABASE_URL, atau database dev worktree ini). Lihat `--bantuan`.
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

import { syncArchivePhotos } from "../foto/arsip.ts";
import { commonsHttp } from "../foto/commons.ts";
import { INDONESIA_EXTRACT_SOURCE } from "./bulanan.ts";
import { featureFromGeojsonLine } from "./geojson.ts";
import { importOsmPlaces, type OsmFeature } from "./impor.ts";

const HELP = `Pemakaian: pnpm osm:impor [opsi]

Tanpa opsi: unduh ekstrak Indonesia penuh (~1,7 GB) dari Geofabrik lalu impor.

  --wilayah <nama>    ekstrak satu wilayah saja: java, sumatra, kalimantan, sulawesi,
                      nusa-tenggara, maluku, papua (tidak menyembunyikan Tempat lain)
  --berkas <path>     pakai berkas .osm.pbf yang sudah ada, tanpa mengunduh
  --sebagian          jangan sembunyikan Tempat yang tidak ada di ekstrak
  --unduh-ulang       unduh ulang walau berkasnya sudah ada di cache
  --bantuan           tampilkan bantuan ini

Butuh osmium-tool di PATH, atau Docker (image masjid-connect-osmium dibangun otomatis).`;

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

/** Kotak (bujur barat, lintang selatan, bujur timur, lintang utara) untuk laporan cek. */
const CHECK_AREAS = {
  Jabodetabek: [106.48, -6.8, 107.18, -6.08],
  "Bandung Raya": [107.4, -7.1, 107.85, -6.78],
} as const;

const { values: options } = parseArgs({
  options: {
    region: { type: "string" },
    file: { type: "string" },
    partial: { type: "boolean", default: false },
    "unduh-ulang": { type: "boolean", default: false },
    help: { type: "boolean", default: false },
  },
});

if (options.help) {
  console.log(HELP);
  process.exit(0);
}
if (options.region && !(REGIONS as readonly string[]).includes(options.region)) {
  console.error(`Wilayah tidak dikenal: ${options.region}\n\n${HELP}`);
  process.exit(1);
}

// Sama seperti CLI db: baca .env API supaya menyasar database yang sama.
const envApi = join(repoRoot(), "apps/api/.env");
if (existsSync(envApi)) process.loadEnvFile(envApi);

const cache = join(repoRoot(), ".cache/osm");
mkdirSync(cache, { recursive: true });

// pnpm menjalankan skrip dari folder paket; INIT_CWD adalah folder tempat perintah diketik.
const pbf = options.file
  ? resolve(process.env.INIT_CWD ?? process.cwd(), options.file)
  : await downloadExtract(options.region);
if (!existsSync(pbf)) {
  console.error(`Berkas tidak ditemukan: ${pbf}`);
  process.exit(1);
}
const geojsonseq = filterWithOsmium(pbf);

const features: OsmFeature[] = [];
const line = createInterface({ input: createReadStream(geojsonseq), crlfDelay: Infinity });
for await (const b of line) {
  const f = featureFromGeojsonLine(b);
  if (f) features.push(f);
}
console.log(`[osm] ${features.length} fitur dari ${basename(geojsonseq)}`);

const db = createDb(devDatabaseUrl());
try {
  const start = performance.now();
  const result = await importOsmPlaces(db, features, {
    now: new Date(),
    source: options.file ? basename(pbf) : extractUrl(options.region),
    hideMissing: !options.partial && !options.region,
  });
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  console.log(`[osm] impor selesai dalam ${seconds} dtk:`, result);
  await reportCheckAreas(db);
  console.log("[osm] menelusuri Foto Arsip di Wikimedia Commons");
  console.log("[osm] Foto Arsip:", await syncArchivePhotos(db, commonsHttp(), { now: new Date() }));
} finally {
  await db.$client.end();
}

function extractUrl(region: string | undefined): string {
  return region ? `${GEOFABRIK}/${region}/${region}-latest.osm.pbf` : INDONESIA_EXTRACT_SOURCE;
}

async function downloadExtract(region: string | undefined): Promise<string> {
  const url = extractUrl(region);
  const target = join(cache, basename(url));
  if (existsSync(target) && !options["unduh-ulang"]) {
    console.log(`[osm] memakai ${target} (pakai --unduh-ulang untuk yang terbaru)`);
    return target;
  }
  console.log(`[osm] mengunduh ${url}`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Gagal mengunduh ${url}: HTTP ${res.status}`);
  const temporary = `${target}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(temporary));
  renameSync(temporary, target);
  return target;
}

/**
 * amenity=place_of_worship DAN religion=muslim: dua kali tags-filter, karena beberapa
 * ekspresi dalam satu tags-filter digabung dengan ATAU. Node rujukan way tetap disimpan
 * (tanpa -R) supaya geometri area bisa dirakit.
 */
function filterWithOsmium(pbfFile: string): string {
  const dir = dirname(pbfFile);
  const name = basename(pbfFile).replace(/\.osm\.pbf$/, "");
  const worship = `${name}.ibadah.osm.pbf`;
  const muslim = `${name}.muslim.osm.pbf`;
  const result = `${name}.muslim.geojsonseq`;
  const osmium = runOsmium(dir);
  console.log("[osm] menyaring dengan osmium");
  osmium(["tags-filter", basename(pbfFile), "nwr/amenity=place_of_worship", "-o", worship]);
  osmium(["tags-filter", worship, "nwr/religion=muslim", "-o", muslim]);
  osmium(["export", muslim, "-f", "geojsonseq", "-a", "type,id", "-o", result]);
  return join(dir, result);
}

/** osmium lokal bila ada, selain itu lewat Docker dengan `dir` dipasang di /data. */
function runOsmium(dir: string): (args: string[]) => void {
  const local = spawnSync("osmium", ["--version"], { stdio: "ignore" }).status === 0;
  if (local) {
    return (args) =>
      execFileSync("osmium", [...args, "--overwrite"], { cwd: dir, stdio: "inherit" });
  }
  const hasImage =
    spawnSync("docker", ["image", "inspect", IMAGE_OSMIUM], { stdio: "ignore" }).status === 0;
  if (!hasImage) {
    console.log(`[osm] osmium tidak ditemukan; membangun image Docker ${IMAGE_OSMIUM}`);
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

/** Ringkasan Tempat yang tampil di area cek, untuk diperiksa manual setelah impor. */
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
