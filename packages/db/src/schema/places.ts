import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  geometry,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./users.ts";

export const placeKind = pgEnum("place_kind", ["mosque", "musalla", "building", "open_space"]);
export const placeStatus = pgEnum("place_status", [
  "proposed",
  "verified",
  "rejected",
  "withdrawn",
]);
export const placeTimeZone = pgEnum("place_time_zone", ["WIB", "WITA", "WIT"]);
export const osmElementType = pgEnum("osm_element_type", ["node", "way", "relation"]);

/**
 * Place fields a User can correct through an Edit Proposal. Fields listed in
 * `correctedFields` are not overwritten by the OSM import. `location` also guards `timeZone`.
 */
export const CORRECTABLE_FIELDS = ["name", "kind", "location", "address", "commonsRef"] as const;
export type CorrectableField = (typeof CORRECTABLE_FIELDS)[number];
export const placeFacility = pgEnum("place_facility", [
  "motorcycle_parking",
  "car_parking",
  "womens_area",
  "air_conditioning",
  "ablution_area",
]);

/** Place: one concrete spot where Lectures are held (see GLOSSARY.md). */
export const places = pgTable(
  "places",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: placeKind("kind").notNull(),
    name: text("name").notNull(),
    address: text("address"),
    /** x = longitude, y = latitude, SRID 4326. */
    location: geometry("location", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    timeZone: placeTimeZone("time_zone").notNull(),
    status: placeStatus("status").notNull().default("proposed"),
    /** Incremented by every correction while Proposed, so a Confirmation is for content that was seen. */
    revision: integer("revision").notNull().default(0),
    /** Facilities filled in so far; empty means no information yet. */
    facilities: placeFacility("facilities")
      .array()
      .notNull()
      .default(sql`'{}'::place_facility[]`),
    /** Proposing User (null for OSM imports and sample data). */
    proposerId: text("proposer_id").references(() => users.id),
    /** OSM origin (type + id) for imported Places; null for Places proposed by users. */
    osmType: osmElementType("osm_type"),
    osmId: bigint("osm_id", { mode: "number" }),
    /** Time of the last import that still contained this Place. */
    osmLastSeenAt: timestamp("osm_last_seen_at", { withTimezone: true }),
    /** `wikimedia_commons` tag (File:… or Category:…), the source of Archive Photos. */
    commonsRef: text("commons_ref"),
    correctedFields: text("corrected_fields")
      .$type<CorrectableField>()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Hidden from the public, e.g. because it disappeared from OSM and has no Lecture. */
    hidden: boolean("hidden").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("places_osm_unique").on(t.osmType, t.osmId),
    index("places_location_gist").using("gist", t.location),
    index("places_location_geog_gist").using("gist", sql`(${t.location}::geography)`),
    index("places_name_trgm").using("gin", t.name.op("gin_trgm_ops")),
  ],
);
