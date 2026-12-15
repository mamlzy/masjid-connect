import { sql } from "drizzle-orm";
import { boolean, index, integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { KOTA_IDS, TEMA } from "../kota.ts";
import type { JenisNotifikasi } from "../notifikasi.ts";

export const kota = pgEnum("kota", KOTA_IDS);
export const tema = pgEnum("tema", TEMA);

const waktu = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Pengguna (lihat GLOSSARY.md). Ini tabel `user` milik better-auth: apps/api memetakan
 * nama kolom bawaannya (name, image, createdAt, updatedAt) ke kolom di sini.
 * Peran Admin tidak disimpan; ditentukan dari daftar email di konfigurasi server.
 */
export const pengguna = pgTable("pengguna", {
  id: text("id").primaryKey(),
  /** Nama lengkap dari Google. Tidak pernah tampil publik; pakai `namaTampilan`. */
  nama: text("nama").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  /** Foto profil Google. Tidak pernah dikembalikan oleh prosedur mana pun. */
  fotoGoogle: text("foto_google"),
  namaTampilan: text("nama_tampilan").notNull(),
  ditahan: boolean("ditahan").notNull().default(false),
  /** Admin sudah meninjau akun Ditahan ini dan mempertahankan statusnya. */
  ditahanDipertahankan: boolean("ditahan_dipertahankan").notNull().default(false),
  /**
   * Jumlah Usulan Ditolak saat Admin terakhir memulihkan akun ini. Ditolak sebelum
   * dipulihkan tidak dihitung lagi untuk aturan Ditahan.
   */
  ditolakSaatDipulihkan: integer("ditolak_saat_dipulihkan").notNull().default(0),
  /** Jumlah Foto Jamaah yang dihapus Admin saat akun ini terakhir dipulihkan (sama seperti di atas). */
  fotoDihapusSaatDipulihkan: integer("foto_dihapus_saat_dipulihkan").notNull().default(0),
  kota: kota("kota"),
  tema: tema("tema").notNull().default("sistem"),
  /** Jenis notifikasi push yang dimatikan Pengguna; defaultnya semua nyala. */
  notifikasiMati: text("notifikasi_mati")
    .$type<JenisNotifikasi>()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  /** Waktu pembuatan akun, untuk batas akun baru (< 24 jam). */
  dibuatPada: waktu("dibuat_pada").notNull().defaultNow(),
  diubahPada: waktu("diubah_pada").notNull().defaultNow(),
});

/** Sesi login better-auth (infrastruktur). */
export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: waktu("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: waktu("created_at").notNull().defaultNow(),
    updatedAt: waktu("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

/** Akun penyedia login (Google) milik better-auth (infrastruktur). */
export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: waktu("access_token_expires_at"),
    refreshTokenExpiresAt: waktu("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: waktu("created_at").notNull().defaultNow(),
    updatedAt: waktu("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

/** Token sementara better-auth, misalnya state OAuth (infrastruktur). */
export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: waktu("expires_at").notNull(),
    createdAt: waktu("created_at").notNull().defaultNow(),
    updatedAt: waktu("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);
