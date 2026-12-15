import { index, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { JENIS_NOTIFIKASI } from "../notifikasi.ts";
import { pengguna } from "./pengguna.ts";

const waktu = (name: string) => timestamp(name, { withTimezone: true });

export const jenisNotifikasi = pgEnum("jenis_notifikasi", JENIS_NOTIFIKASI);
export const statusNotifikasi = pgEnum("status_notifikasi", [
  /** Menunggu dikirim oleh penjadwal. */
  "antre",
  /** Sampai ke minimal satu perangkat; dihitung untuk batas harian. */
  "terkirim",
  /** Tidak dikirim: batas harian, jenisnya dimatikan, atau sudah tidak relevan. */
  "dilewati",
  /** Semua perangkat menolak atau tidak bisa dihubungi. */
  "gagal",
]);

/** Langganan Web Push satu perangkat (browser) milik Pengguna. */
export const langgananPush = pgTable(
  "langganan_push",
  {
    endpoint: text("endpoint").primaryKey(),
    penggunaId: text("pengguna_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    dibuatPada: waktu("dibuat_pada").notNull().defaultNow(),
  },
  (t) => [index("langganan_push_pengguna_idx").on(t.penggunaId)],
);

/**
 * Notifikasi untuk satu Pengguna: antrean kirim (outbox) sekaligus log untuk batas
 * harian. Ditulis di dalam transaksi peristiwanya, dikirim penjadwal setelah commit.
 * `kunci` mencegah notifikasi yang sama dua kali (misal pengingat satu Sesi).
 */
export const notifikasi = pgTable(
  "notifikasi",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    penggunaId: text("pengguna_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    jenis: jenisNotifikasi("jenis").notNull(),
    kunci: text("kunci").notNull(),
    judul: text("judul").notNull(),
    isi: text("isi").notNull(),
    /** Path di web, misal `/kajian/<id>`. */
    url: text("url").notNull(),
    status: statusNotifikasi("status").notNull().default("antre"),
    /** Setelah waktu ini notifikasi tidak berguna lagi (misal Sesi sudah mulai). */
    berlakuSampai: waktu("berlaku_sampai"),
    /** Hanya untuk urutan antrean; batas harian memakai `diprosesPada` (jam konteks). */
    dibuatPada: waktu("dibuat_pada").notNull().defaultNow(),
    diprosesPada: waktu("diproses_pada"),
  },
  (t) => [
    unique("notifikasi_pengguna_kunci").on(t.penggunaId, t.kunci),
    index("notifikasi_status_idx").on(t.status),
    index("notifikasi_pengguna_diproses_idx").on(t.penggunaId, t.diprosesPada),
  ],
);
