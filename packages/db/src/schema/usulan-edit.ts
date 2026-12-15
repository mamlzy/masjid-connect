import type { Pola, WaktuKajian } from "@workspace/jadwal";
import { sql } from "drizzle-orm";
import { check, index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { kajian } from "./kajian.ts";
import { pengguna } from "./pengguna.ts";
import { tempat } from "./tempat.ts";

export const statusUsulanEdit = pgEnum("status_usulan_edit", [
  "usulan",
  "terverifikasi",
  "ditolak",
]);

/** Kolom Kajian yang diusulkan berubah. `berhenti` berdiri sendiri (Kajian sudah tidak ada). */
export type NilaiBaruKajian =
  | { berhenti: true }
  | {
      berhenti?: never;
      pola?: Pola;
      waktu?: WaktuKajian;
      judul?: string;
      tema?: string | null;
      audiens?: "umum" | "muslimah" | "ikhwan";
      /** Pemateri tetap pengganti, urut (id Pemateri). */
      pemateri?: string[];
    };

/** Kolom Tempat yang diusulkan berubah. */
export interface NilaiBaruTempat {
  nama?: string;
  jenis?: "masjid" | "musholla" | "gedung" | "ruang_terbuka";
  /** Alamat atau patokan; null = dikosongkan. */
  alamat?: string | null;
  lokasi?: { lng: number; lat: number };
  fasilitas?: ("parkir_motor" | "parkir_mobil" | "area_akhwat" | "ac" | "tempat_wudhu")[];
}

export type NilaiBaru = NilaiBaruKajian | NilaiBaruTempat;

/**
 * Usulan Edit: usulan perubahan permanen pada satu Kajian atau satu Tempat. Data lama
 * tetap berlaku sampai Usulan Edit ini Terverifikasi; saat itu `nilaiBaru` diterapkan.
 */
export const usulanEdit = pgTable(
  "usulan_edit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Tepat satu dari `kajianId`/`tempatId` terisi. */
    kajianId: uuid("kajian_id").references(() => kajian.id, { onDelete: "cascade" }),
    tempatId: uuid("tempat_id").references(() => tempat.id, { onDelete: "cascade" }),
    nilaiBaru: jsonb("nilai_baru").$type<NilaiBaru>().notNull(),
    status: statusUsulanEdit("status").notNull().default("usulan"),
    pengusulId: text("pengusul_id").references(() => pengguna.id),
    dibuatPada: timestamp("dibuat_pada", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("usulan_edit_kajian_idx").on(t.kajianId),
    index("usulan_edit_tempat_idx").on(t.tempatId),
    check("usulan_edit_satu_target", sql`(${t.kajianId} IS NULL) <> (${t.tempatId} IS NULL)`),
  ],
);
