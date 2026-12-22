import { type Db, osmImports, lectures, type CorrectableField, places } from "@workspace/db";
import { guessOsmKind } from "@workspace/db/osm";
import { and, eq, isNotNull, lt, not, sql } from "drizzle-orm";

import { timeZoneFromCoordinates } from "../time-zone.ts";

/** One parsed OSM feature; areas are already reduced to their midpoint. */
export interface OsmFeature {
  type: "node" | "way" | "relation";
  id: number;
  location: { lng: number; lat: number };
  tags: Record<string, string>;
}

export interface ImportOptions {
  /** Import time, from the Clock. */
  now: Date;
  /** URL or file name of the extract, for the import record. */
  source: string;
  /**
   * Hide OSM Places that are not in `feature` (default: true). Turn off for partial
   * extracts (e.g. one island), since everything outside the extract is "missing".
   */
  hideMissing?: boolean;
}

export interface ImportResult {
  created: number;
  updated: number;
  hidden: number;
  /** Features that are not a mosque/musalla or lie outside WIB/WITA/WIT. */
  skipped: number;
}

const BATCH_SIZE = 1000;

/**
 * Places with Lectures (other than Rejected or Withdrawn ones) are not hidden when they disappear from
 * OSM, so community contributions stay findable. Discontinued Lectures still count.
 */
const hasLecture = sql<boolean>`exists (
  select 1 from ${lectures} where ${lectures.placeId} = ${places.id} and ${lectures.status} NOT IN ('rejected', 'withdrawn')
)`;

/** The ADR 0002 filter. The extract is already filtered by osmium; this keeps the core correct on its own. */
function muslimWorshipPlace(tags: OsmFeature["tags"]): boolean {
  return tags.amenity === "place_of_worship" && tags.religion === "muslim";
}

/** `addr:full`, or "street No. number, city" from whichever addr:* tags exist; null if empty. */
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

/** The value from OSM, unless a User has corrected `column`; the corrected value is kept. */
function exceptCorrected(column: CorrectableField, sqlColumnName: string) {
  const c = sql.identifier(sqlColumnName);
  return sql`case when ${column} = any(${places.correctedFields}) then ${places}.${c} else excluded.${c} end`;
}

/**
 * Core of the OSM import (ADR 0002): turns OSM features into Verified Places through an
 * upsert on the OSM id.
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
    // osmium can export a closed way twice (line and area); take the first.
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
            // The time zone follows the location: if the location was corrected, its zone is kept too.
            timeZone: exceptCorrected("location", "time_zone"),
            commonsRef: exceptCorrected("commonsRef", "commons_ref"),
            osmLastSeenAt: sql`excluded.osm_last_seen_at`,
            hidden: false,
          },
        })
        // xmax = 0 only on rows newly created by this INSERT.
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
