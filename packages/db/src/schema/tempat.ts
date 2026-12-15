import { sql } from "drizzle-orm";
import {
  bigint,
  geometry,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const jenisTempat = pgEnum("jenis_tempat", [
  "masjid",
  "musholla",
  "gedung",
  "ruang_terbuka",
]);
export const statusTempat = pgEnum("status_tempat", ["usulan", "terverifikasi", "ditolak"]);
export const zonaWaktu = pgEnum("zona_waktu", ["WIB", "WITA", "WIT"]);

/** Tempat: satu titik konkret tempat Kajian diadakan (lihat GLOSSARY.md). */
export const tempat = pgTable(
  "tempat",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    jenis: jenisTempat("jenis").notNull(),
    nama: text("nama").notNull(),
    alamat: text("alamat"),
    /** x = bujur (longitude), y = lintang (latitude), SRID 4326. */
    lokasi: geometry("lokasi", { type: "point", mode: "xy", srid: 4326 }).notNull(),
    zonaWaktu: zonaWaktu("zona_waktu").notNull(),
    status: statusTempat("status").notNull().default("usulan"),
    osmId: bigint("osm_id", { mode: "number" }).unique(),
    dibuatPada: timestamp("dibuat_pada", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("tempat_lokasi_gist").using("gist", t.lokasi),
    index("tempat_lokasi_geog_gist").using("gist", sql`(${t.lokasi}::geography)`),
    index("tempat_nama_trgm").using("gin", t.nama.op("gin_trgm_ops")),
  ],
);
