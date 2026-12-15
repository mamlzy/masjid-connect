import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Catatan setiap impor OpenStreetMap, juga dasar atribusi ODbL di peta. */
export const imporOsm = pgTable("impor_osm", {
  id: uuid("id").primaryKey().defaultRandom(),
  waktu: timestamp("waktu", { withTimezone: true }).notNull(),
  /** URL atau nama berkas ekstrak yang diimpor. */
  sumber: text("sumber").notNull(),
  dibuat: integer("dibuat").notNull(),
  diperbarui: integer("diperbarui").notNull(),
  disembunyikan: integer("disembunyikan").notNull(),
  dilewati: integer("dilewati").notNull(),
});
