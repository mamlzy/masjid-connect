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

import { sinkronkanFotoArsip } from "../foto/arsip.ts";
import { commonsHttp } from "../foto/commons.ts";
import { SUMBER_EKSTRAK_INDONESIA } from "./bulanan.ts";
import { fiturDariBarisGeojson } from "./geojson.ts";
import { imporTempatOsm, type FiturOsm } from "./impor.ts";

const BANTUAN = `Pemakaian: pnpm osm:impor [opsi]

Tanpa opsi: unduh ekstrak Indonesia penuh (~1,7 GB) dari Geofabrik lalu impor.

  --wilayah <nama>    ekstrak satu wilayah saja: java, sumatra, kalimantan, sulawesi,
                      nusa-tenggara, maluku, papua (tidak menyembunyikan Tempat lain)
  --berkas <path>     pakai berkas .osm.pbf yang sudah ada, tanpa mengunduh
  --sebagian          jangan sembunyikan Tempat yang tidak ada di ekstrak
  --unduh-ulang       unduh ulang walau berkasnya sudah ada di cache
  --bantuan           tampilkan bantuan ini

Butuh osmium-tool di PATH, atau Docker (image masjid-connect-osmium dibangun otomatis).`;

const GEOFABRIK = "https://download.geofabrik.de/asia/indonesia";
const WILAYAH = [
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
const AREA_CEK = {
  Jabodetabek: [106.48, -6.8, 107.18, -6.08],
  "Bandung Raya": [107.4, -7.1, 107.85, -6.78],
} as const;

const { values: opsi } = parseArgs({
  options: {
    wilayah: { type: "string" },
    berkas: { type: "string" },
    sebagian: { type: "boolean", default: false },
    "unduh-ulang": { type: "boolean", default: false },
    bantuan: { type: "boolean", default: false },
  },
});

if (opsi.bantuan) {
  console.log(BANTUAN);
  process.exit(0);
}
if (opsi.wilayah && !(WILAYAH as readonly string[]).includes(opsi.wilayah)) {
  console.error(`Wilayah tidak dikenal: ${opsi.wilayah}\n\n${BANTUAN}`);
  process.exit(1);
}

// Sama seperti CLI db: baca .env API supaya menyasar database yang sama.
const envApi = join(repoRoot(), "apps/api/.env");
if (existsSync(envApi)) process.loadEnvFile(envApi);

const cache = join(repoRoot(), ".cache/osm");
mkdirSync(cache, { recursive: true });

// pnpm menjalankan skrip dari folder paket; INIT_CWD adalah folder tempat perintah diketik.
const pbf = opsi.berkas
  ? resolve(process.env.INIT_CWD ?? process.cwd(), opsi.berkas)
  : await unduhEkstrak(opsi.wilayah);
if (!existsSync(pbf)) {
  console.error(`Berkas tidak ditemukan: ${pbf}`);
  process.exit(1);
}
const geojsonseq = saringDenganOsmium(pbf);

const fitur: FiturOsm[] = [];
const baris = createInterface({ input: createReadStream(geojsonseq), crlfDelay: Infinity });
for await (const b of baris) {
  const f = fiturDariBarisGeojson(b);
  if (f) fitur.push(f);
}
console.log(`[osm] ${fitur.length} fitur dari ${basename(geojsonseq)}`);

const db = createDb(devDatabaseUrl());
try {
  const mulai = performance.now();
  const hasil = await imporTempatOsm(db, fitur, {
    waktu: new Date(),
    sumber: opsi.berkas ? basename(pbf) : urlEkstrak(opsi.wilayah),
    sembunyikanYangHilang: !opsi.sebagian && !opsi.wilayah,
  });
  const detik = ((performance.now() - mulai) / 1000).toFixed(1);
  console.log(`[osm] impor selesai dalam ${detik} dtk:`, hasil);
  await laporkanAreaCek(db);
  console.log("[osm] menelusuri Foto Arsip di Wikimedia Commons");
  console.log(
    "[osm] Foto Arsip:",
    await sinkronkanFotoArsip(db, commonsHttp(), { waktu: new Date() }),
  );
} finally {
  await db.$client.end();
}

function urlEkstrak(wilayah: string | undefined): string {
  return wilayah ? `${GEOFABRIK}/${wilayah}/${wilayah}-latest.osm.pbf` : SUMBER_EKSTRAK_INDONESIA;
}

async function unduhEkstrak(wilayah: string | undefined): Promise<string> {
  const url = urlEkstrak(wilayah);
  const tujuan = join(cache, basename(url));
  if (existsSync(tujuan) && !opsi["unduh-ulang"]) {
    console.log(`[osm] memakai ${tujuan} (pakai --unduh-ulang untuk yang terbaru)`);
    return tujuan;
  }
  console.log(`[osm] mengunduh ${url}`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Gagal mengunduh ${url}: HTTP ${res.status}`);
  const sementara = `${tujuan}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(sementara));
  renameSync(sementara, tujuan);
  return tujuan;
}

/**
 * amenity=place_of_worship DAN religion=muslim: dua kali tags-filter, karena beberapa
 * ekspresi dalam satu tags-filter digabung dengan ATAU. Node rujukan way tetap disimpan
 * (tanpa -R) supaya geometri area bisa dirakit.
 */
function saringDenganOsmium(berkasPbf: string): string {
  const dir = dirname(berkasPbf);
  const nama = basename(berkasPbf).replace(/\.osm\.pbf$/, "");
  const ibadah = `${nama}.ibadah.osm.pbf`;
  const muslim = `${nama}.muslim.osm.pbf`;
  const hasil = `${nama}.muslim.geojsonseq`;
  const osmium = jalankanOsmium(dir);
  console.log("[osm] menyaring dengan osmium");
  osmium(["tags-filter", basename(berkasPbf), "nwr/amenity=place_of_worship", "-o", ibadah]);
  osmium(["tags-filter", ibadah, "nwr/religion=muslim", "-o", muslim]);
  osmium(["export", muslim, "-f", "geojsonseq", "-a", "type,id", "-o", hasil]);
  return join(dir, hasil);
}

/** osmium lokal bila ada, selain itu lewat Docker dengan `dir` dipasang di /data. */
function jalankanOsmium(dir: string): (args: string[]) => void {
  const lokal = spawnSync("osmium", ["--version"], { stdio: "ignore" }).status === 0;
  if (lokal) {
    return (args) =>
      execFileSync("osmium", [...args, "--overwrite"], { cwd: dir, stdio: "inherit" });
  }
  const adaImage =
    spawnSync("docker", ["image", "inspect", IMAGE_OSMIUM], { stdio: "ignore" }).status === 0;
  if (!adaImage) {
    console.log(`[osm] osmium tidak ditemukan; membangun image Docker ${IMAGE_OSMIUM}`);
    execFileSync("docker", ["build", "-t", IMAGE_OSMIUM, "-"], {
      input:
        "FROM debian:trixie-slim\n" +
        "RUN apt-get update && apt-get install -y --no-install-recommends osmium-tool" +
        " && rm -rf /var/lib/apt/lists/*\n",
      stdio: ["pipe", "inherit", "inherit"],
    });
  }
  const pengguna = `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`;
  return (args) =>
    execFileSync(
      "docker",
      ["run", "--rm", "-u", pengguna, "-v", `${dir}:/data`, "-w", "/data", IMAGE_OSMIUM].concat([
        "osmium",
        ...args,
        "--overwrite",
      ]),
      { stdio: "inherit" },
    );
}

/** Ringkasan Tempat yang tampil di area cek, untuk diperiksa manual setelah impor. */
async function laporkanAreaCek(koneksi: Db) {
  for (const [nama, [barat, selatan, timur, utara]] of Object.entries(AREA_CEK)) {
    const dalamArea = sql`not tersembunyi and osm_id is not null
      and lokasi && st_makeenvelope(${barat}, ${selatan}, ${timur}, ${utara}, 4326)`;
    const jumlah = await koneksi.execute<{ jenis: string; zona_waktu: string; jumlah: number }>(
      sql`select jenis, zona_waktu, count(*)::int as jumlah from tempat
          where ${dalamArea} group by jenis, zona_waktu order by jenis`,
    );
    const contoh = await koneksi.execute<{
      nama: string;
      jenis: string;
      referensi_commons: string;
    }>(
      sql`select nama, jenis, referensi_commons from tempat
          where ${dalamArea} and referensi_commons is not null order by nama limit 5`,
    );
    console.log(`\n[osm] ${nama}`);
    console.table(jumlah.rows);
    console.log("Contoh yang punya referensi Commons:");
    console.table(contoh.rows);
  }
}
