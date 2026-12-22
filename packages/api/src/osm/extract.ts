/** Getting a Geofabrik extract and running osmium on it, shared by the OSM command-line tools. */
import { execFileSync, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, renameSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { repoRoot } from "@workspace/db/dev";

import { INDONESIA_EXTRACT_SOURCE } from "./monthly.ts";

const GEOFABRIK = "https://download.geofabrik.de/asia/indonesia";
const IMAGE_OSMIUM = "masjid-connect-osmium";

/** Where downloads and every intermediate file go (gitignored). */
function cacheDir(): string {
  const cache = join(repoRoot(), ".cache/osm");
  mkdirSync(cache, { recursive: true });
  return cache;
}

export function extractUrl(region: string | undefined): string {
  return region ? `${GEOFABRIK}/${region}/${region}-latest.osm.pbf` : INDONESIA_EXTRACT_SOURCE;
}

/** Path of the extract to read: the given file, or a (cached) download. Exits if it is missing. */
export async function findExtract(options: {
  file?: string;
  region?: string;
  redownload: boolean;
}): Promise<string> {
  // pnpm runs scripts from the package folder; INIT_CWD is the folder the command was typed in.
  const pbf = options.file
    ? resolve(process.env.INIT_CWD ?? process.cwd(), options.file)
    : await downloadExtract(options.region, options.redownload);
  if (!existsSync(pbf)) {
    console.error(`File not found: ${pbf}`);
    process.exit(1);
  }
  return pbf;
}

async function downloadExtract(region: string | undefined, redownload: boolean): Promise<string> {
  const url = extractUrl(region);
  const target = join(cacheDir(), basename(url));
  if (existsSync(target) && !redownload) {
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
 * osmium for one extract: local when installed, otherwise through Docker. Pass absolute paths:
 * the extract itself, and `output(suffix)` for files derived from it. Those go to the cache,
 * so an extract given with `--file` can live in a read-only or shared folder.
 */
export function osmiumFor(pbf: string): {
  run: (args: string[]) => void;
  output: (suffix: string) => string;
} {
  const cache = cacheDir();
  const name = basename(pbf).replace(/\.osm\.pbf$/, "");
  const output = (suffix: string) => join(cache, `${name}.${suffix}`);

  if (spawnSync("osmium", ["--version"], { stdio: "ignore" }).status === 0) {
    return {
      output,
      run: (args) => execFileSync("osmium", [...args, "--overwrite"], { stdio: "inherit" }),
    };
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
  // Same paths inside the container as outside, so callers don't care which osmium runs.
  const source = dirname(pbf);
  const mounts = ["-v", `${cache}:${cache}`];
  if (source !== cache) mounts.push("-v", `${source}:${source}:ro`);
  return {
    output,
    run: (args) =>
      execFileSync(
        "docker",
        ["run", "--rm", "-u", user, ...mounts, IMAGE_OSMIUM, "osmium", ...args, "--overwrite"],
        { stdio: "inherit" },
      ),
  };
}
