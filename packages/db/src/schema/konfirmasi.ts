import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { pengguna } from "./pengguna.ts";

/** Jenis data yang bisa diberi Konfirmasi (ADR 0005). */
export const jenisTargetKonfirmasi = pgEnum("jenis_target_konfirmasi", [
  "kajian",
  "tempat",
  "pemateri",
  "perubahan",
  "usulan_edit",
]);
export const nilaiKonfirmasi = pgEnum("nilai_konfirmasi", ["benar", "tidak_sesuai"]);

/**
 * Konfirmasi: suara satu Pengguna atas satu Usulan. Satu baris per Pengguna per target
 * (bisa diubah). Targetnya generik (`jenis` + `targetId`), jadi tanpa FK ke tabel target.
 */
export const konfirmasi = pgTable(
  "konfirmasi",
  {
    jenis: jenisTargetKonfirmasi("jenis").notNull(),
    targetId: uuid("target_id").notNull(),
    penggunaId: text("pengguna_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    nilai: nilaiKonfirmasi("nilai").notNull(),
    dibuatPada: timestamp("dibuat_pada", { withTimezone: true }).notNull().defaultNow(),
    diubahPada: timestamp("diubah_pada", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.jenis, t.targetId, t.penggunaId] }),
    index("konfirmasi_pengguna_idx").on(t.penggunaId),
  ],
);

/**
 * Pengaturan yang bisa diubah Admin. Satu baris saja (`id` selalu true); bila belum ada
 * baris, nilai default di kolom berlaku.
 */
export const pengaturan = pgTable(
  "pengaturan",
  {
    id: boolean("id").primaryKey().default(true),
    /** Terverifikasi butuh minimal sekian Konfirmasi benar ... */
    ambangKonfirmasi: integer("ambang_konfirmasi").notNull().default(3),
    /** ... dan skor bersih (benar − tidak sesuai) minimal sekian. Ditolak pada skor ≤ −ambang. */
    ambangSkor: integer("ambang_skor").notNull().default(3),
    diubahPada: timestamp("diubah_pada", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("pengaturan_satu_baris", sql`${t.id}`),
    check("pengaturan_ambang_positif", sql`${t.ambangKonfirmasi} >= 1 AND ${t.ambangSkor} >= 1`),
  ],
);
