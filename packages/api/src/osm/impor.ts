import { type Db, osmImports, lectures, type CorrectableField, places } from "@workspace/db";
import { guessOsmKind } from "@workspace/db/osm";
import { and, eq, isNotNull, lt, not, sql } from "drizzle-orm";

import { timeZoneFromCoordinates } from "../zona-waktu.ts";

/** Satu fitur OSM yang sudah diurai; area sudah diubah menjadi titik tengahnya. */
export interface OsmFeature {
  type: "node" | "way" | "relation";
  id: number;
  location: { lng: number; lat: number };
  tags: Record<string, string>;
}

export interface ImportOptions {
  /** Waktu impor, dari Clock. */
  now: Date;
  /** URL atau nama berkas ekstrak, untuk catatan impor. */
  source: string;
  /**
   * Sembunyikan Tempat OSM yang tidak ada di `fitur` (default: true). Matikan untuk
   * ekstrak sebagian (misal satu pulau), karena di luar ekstrak semuanya "hilang".
   */
  hideMissing?: boolean;
}

export interface ImportResult {
  created: number;
  updated: number;
  hidden: number;
  /** Fitur yang bukan masjid/musholla atau berada di luar WIB/WITA/WIT. */
  skipped: number;
}

const BATCH_SIZE = 1000;

/**
 * Tempat yang punya Kajian (selain yang Ditolak) tidak disembunyikan saat hilang dari OSM,
 * supaya kontribusi jamaah tetap bisa ditemukan. Kajian Berhenti tetap dihitung.
 */
const hasLecture = sql<boolean>`exists (
  select 1 from ${lectures} where ${lectures.placeId} = ${places.id} and ${lectures.status} <> 'rejected'
)`;

/** Saringan ADR 0002. Ekstrak sudah disaring osmium; ini menjaga inti tetap benar sendiri. */
function muslimWorshipPlace(tags: OsmFeature["tags"]): boolean {
  return tags.amenity === "place_of_worship" && tags.religion === "muslim";
}

/** `addr:full`, atau "jalan No. nomor, kota" dari tag addr:* yang ada; null bila kosong. */
function addressFromTags(tags: OsmFeature["tags"]): string | null {
  const full = tags["addr:full"]?.trim();
  if (full) return full;
  const number = tags["addr:housenumber"]?.trim();
  const street = [
    tags["addr:street"]?.trim(),
    number && (/^no/i.test(number) ? number : `No. ${number}`),
  ]
    .filter(Boolean)
    .join(" ");
  const sections = [street, tags["addr:city"]?.trim()].filter(Boolean);
  return sections.length > 0 ? sections.join(", ") : null;
}

/** Nilai dari OSM, kecuali Pengguna sudah mengoreksi `kolom`; nilai koreksinya dipertahankan. */
function exceptCorrected(column: CorrectableField, sqlColumnName: string) {
  const c = sql.identifier(sqlColumnName);
  return sql`case when ${column} = any(${places.correctedFields}) then ${places}.${c} else excluded.${c} end`;
}

/**
 * Inti impor OSM (ADR 0002): mengubah fitur OSM menjadi Tempat Terverifikasi lewat
 * upsert berdasarkan id OSM.
 */
export async function importOsmPlaces(
  db: Db,
  feature: Iterable<OsmFeature>,
  options: ImportOptions,
): Promise<ImportResult> {
  const result: ImportResult = { created: 0, updated: 0, hidden: 0, skipped: 0 };
  const rows: (typeof places.$inferInsert)[] = [];
  const seen = new Set<string>();
  for (const f of feature) {
    // osmium bisa mengekspor satu way tertutup dua kali (garis dan area); ambil yang pertama.
    const key = `${f.type}/${f.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const timeZone =
      muslimWorshipPlace(f.tags) && timeZoneFromCoordinates(f.location.lat, f.location.lng);
    if (!timeZone) {
      result.skipped++;
      continue;
    }
    const name = f.tags.name?.trim() || "Masjid";
    rows.push({
      osmType: f.type,
      osmId: f.id,
      name,
      kind: guessOsmKind(name),
      location: { x: f.location.lng, y: f.location.lat },
      timeZone,
      address: addressFromTags(f.tags),
      commonsRef: f.tags.wikimedia_commons ?? null,
      status: "verified",
      osmLastSeenAt: options.now,
      createdAt: options.now,
    });
  }
  await db.transaction(async (tx) => {
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const stored = await tx
        .insert(places)
        .values(rows.slice(i, i + BATCH_SIZE))
        .onConflictDoUpdate({
          target: [places.osmType, places.osmId],
          set: {
            name: exceptCorrected("name", "name"),
            kind: exceptCorrected("kind", "kind"),
            address: exceptCorrected("address", "address"),
            location: exceptCorrected("location", "location"),
            // Zona waktu mengikuti lokasi: bila lokasi dikoreksi, zonanya ikut dipertahankan.
            timeZone: exceptCorrected("location", "time_zone"),
            commonsRef: exceptCorrected("commonsRef", "commons_ref"),
            osmLastSeenAt: sql`excluded.osm_last_seen_at`,
            hidden: false,
          },
        })
        // xmax = 0 hanya pada baris yang baru dibuat oleh INSERT ini.
        .returning({ inserted: sql<boolean>`(xmax = 0)` });
      for (const { inserted } of stored) {
        if (inserted) result.created++;
        else result.updated++;
      }
    }

    if (options.hideMissing ?? true) {
      const hidden = await tx
        .update(places)
        .set({ hidden: true })
        .where(
          and(
            isNotNull(places.osmId),
            lt(places.osmLastSeenAt, options.now),
            eq(places.hidden, false),
            not(hasLecture),
          ),
        )
        .returning({ id: places.id });
      result.hidden = hidden.length;
    }

    await tx.insert(osmImports).values({
      ranAt: options.now,
      source: options.source,
      created: result.created,
      updated: result.updated,
      hidden: result.hidden,
      skipped: result.skipped,
    });
  });
  return result;
}
