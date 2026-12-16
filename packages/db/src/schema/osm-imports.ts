import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Log of every OpenStreetMap import, also the basis of the ODbL attribution on the map. */
export const osmImports = pgTable("osm_imports", {
  id: uuid("id").primaryKey().defaultRandom(),
  ranAt: timestamp("ran_at", { withTimezone: true }).notNull(),
  /** URL or file name of the imported extract. */
  source: text("source").notNull(),
  created: integer("created").notNull(),
  updated: integer("updated").notNull(),
  hidden: integer("hidden").notNull(),
  skipped: integer("skipped").notNull(),
});
