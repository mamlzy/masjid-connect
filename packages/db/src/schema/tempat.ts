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

import { pengguna } from "./pengguna.ts";

export const jenisTempat = pgEnum("jenis_tempat", [
  "masjid",
  "musholla",
  "gedung",
  "ruang_terbuka",
]);
export const statusTempat = pgEnum("status_tempat", ["usulan", "terverifikasi", "ditolak"]);
export const zonaWaktu = pgEnum("zona_waktu", ["WIB", "WITA", "WIT"]);
export const fasilitasTempat = pgEnum("fasilitas_tempat", [
  "parkir_motor",
  "parkir_mobil",
  "area_akhwat",
  "ac",
  "tempat_wudhu",
]);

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
    /** Fasilitas yang sudah diisi; kosong berarti belum ada info. */
    fasilitas: fasilitasTempat("fasilitas")
      .array()
      .notNull()
      .default(sql`'{}'::fasilitas_tempat[]`),
    /** Pengguna pengusul (null untuk hasil impor OSM dan data contoh). */
    pengusulId: text("pengusul_id").references(() => pengguna.id),
    osmId: bigint("osm_id", { mode: "number" }).unique(),
    dibuatPada: timestamp("dibuat_pada", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("tempat_lokasi_gist").using("gist", t.lokasi),
    index("tempat_lokasi_geog_gist").using("gist", sql`(${t.lokasi}::geography)`),
    index("tempat_nama_trgm").using("gin", t.nama.op("gin_trgm_ops")),
  ],
);
