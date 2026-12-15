import type { Jam, Pola, Tanggal, WaktuKajian } from "@workspace/jadwal";
import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

import { pengguna } from "./pengguna.ts";
import { tempat } from "./tempat.ts";

export const jenisKajian = pgEnum("jenis_kajian", ["rutin", "sekali"]);
export const audiensKajian = pgEnum("audiens_kajian", ["umum", "muslimah", "ikhwan"]);
export const statusKajian = pgEnum("status_kajian", [
  "usulan",
  "terverifikasi",
  "ditolak",
  "berhenti",
]);
export const genderPemateri = pgEnum("gender_pemateri", ["pria", "wanita"]);
export const statusPemateri = pgEnum("status_pemateri", ["usulan", "terverifikasi", "ditolak"]);
export const jenisPerubahan = pgEnum("jenis_perubahan", ["libur", "ganti_pemateri", "ganti_jam"]);
export const statusPerubahan = pgEnum("status_perubahan", ["usulan", "terverifikasi", "ditolak"]);

/**
 * Kajian: pola dalam waktu lokal Tempat (ADR 0004). `pola` dan `waktu` memakai bentuk
 * `Pola`/`WaktuKajian` dari @workspace/jadwal apa adanya; Sesi dihitung, tidak disimpan.
 */
export const kajian = pgTable(
  "kajian",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tempatId: uuid("tempat_id")
      .notNull()
      .references(() => tempat.id),
    /** Rutin atau Sekali. Selalu sejalan dengan `pola.jenis` (dijaga constraint). */
    jenis: jenisKajian("jenis").notNull(),
    pola: jsonb("pola").$type<Pola>().notNull(),
    waktu: jsonb("waktu").$type<WaktuKajian>().notNull(),
    judul: text("judul").notNull(),
    /** Tema atau kitab yang dibahas. */
    tema: text("tema"),
    audiens: audiensKajian("audiens").notNull().default("umum"),
    linkLive: text("link_live"),
    catatan: text("catatan"),
    status: statusKajian("status").notNull().default("usulan"),
    /** Pengguna pengusul (null untuk data contoh/impor). */
    pengusulId: text("pengusul_id").references(() => pengguna.id),
    dibuatPada: timestamp("dibuat_pada", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("kajian_tempat_idx").on(t.tempatId),
    check(
      "kajian_jenis_sesuai_pola",
      sql`(${t.jenis} = 'sekali') = (${t.pola}->>'jenis' = 'sekali')`,
    ),
  ],
);

/** Pemateri: orang yang mengisi Kajian (lihat GLOSSARY.md). */
export const pemateri = pgTable(
  "pemateri",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nama: text("nama").notNull(),
    /** Misal "Ustadz", "Ustadzah", "Syaikh", "Dr."; null bila tanpa gelar. */
    gelar: text("gelar"),
    /** Diturunkan dari gelar, atau diisi bila gelarnya netral. Menentukan placeholder avatar. */
    gender: genderPemateri("gender").notNull(),
    alias: text("alias")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Link resmi (YouTube, Instagram, ...). */
    link: text("link")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    status: statusPemateri("status").notNull().default("usulan"),
    pengusulId: text("pengusul_id").references(() => pengguna.id),
    /** Hasil penggabungan Admin: Pemateri ini sudah dilebur ke Pemateri lain. */
    digabungKe: uuid("digabung_ke").references((): AnyPgColumn => pemateri.id),
    dibuatPada: timestamp("dibuat_pada", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("pemateri_nama_trgm").using("gin", t.nama.op("gin_trgm_ops"))],
);

/** Pemateri tetap sebuah Kajian (nol, satu, atau beberapa), urut sesuai `urutan`. */
export const kajianPemateri = pgTable(
  "kajian_pemateri",
  {
    kajianId: uuid("kajian_id")
      .notNull()
      .references(() => kajian.id, { onDelete: "cascade" }),
    pemateriId: uuid("pemateri_id")
      .notNull()
      .references(() => pemateri.id),
    urutan: integer("urutan").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.kajianId, t.pemateriId] }),
    index("kajian_pemateri_pemateri_idx").on(t.pemateriId),
  ],
);

/** Perubahan: pengecualian untuk satu Sesi (libur, ganti Pemateri, ganti jam). */
export const perubahan = pgTable(
  "perubahan",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kajianId: uuid("kajian_id")
      .notNull()
      .references(() => kajian.id, { onDelete: "cascade" }),
    /** Tanggal Sesi, lokal Tempat. */
    tanggal: date("tanggal", { mode: "string" }).$type<Tanggal>().notNull(),
    jenis: jenisPerubahan("jenis").notNull(),
    /** Pemateri pengganti, urut; hanya untuk ganti_pemateri. */
    pemateri: uuid("pemateri").array(),
    /** Jam baru `HH:MM`; hanya untuk ganti_jam. */
    jam: text("jam").$type<Jam>(),
    status: statusPerubahan("status").notNull().default("usulan"),
    pengusulId: text("pengusul_id").references(() => pengguna.id),
    dibuatPada: timestamp("dibuat_pada", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("perubahan_kajian_tanggal_idx").on(t.kajianId, t.tanggal),
    check(
      "perubahan_nilai_sesuai_jenis",
      sql`(${t.jenis} = 'ganti_pemateri') = (${t.pemateri} IS NOT NULL)
        AND (${t.jenis} = 'ganti_jam') = (${t.jam} IS NOT NULL)`,
    ),
  ],
);
