import { sql } from "drizzle-orm";
import {
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { kajian, pemateri } from "./kajian.ts";
import { pengguna } from "./pengguna.ts";
import { tempat } from "./tempat.ts";

const waktu = (name: string) => timestamp(name, { withTimezone: true });

/** `dihapus`: dihapus Admin (berkasnya ikut dihapus dari PhotoStorage). */
export const statusFoto = pgEnum("status_foto", ["tampil", "dihapus"]);

/**
 * Foto Jamaah: foto sebuah Tempat (opsional dikaitkan ke Kajian) yang diunggah Pengguna.
 * Berkasnya ada di PhotoStorage dengan kunci `kunci`; tabel ini hanya menyimpan rujukannya.
 */
export const fotoJamaah = pgTable(
  "foto_jamaah",
  {
    id: uuid("id").primaryKey(),
    tempatId: uuid("tempat_id")
      .notNull()
      .references(() => tempat.id, { onDelete: "cascade" }),
    kajianId: uuid("kajian_id").references(() => kajian.id, { onDelete: "set null" }),
    pengunggahId: text("pengunggah_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    /** Kunci berkas di PhotoStorage. */
    kunci: text("kunci").notNull().unique(),
    lebar: integer("lebar").notNull(),
    tinggi: integer("tinggi").notNull(),
    /** Ukuran berkas tersimpan, dalam byte. */
    ukuran: integer("ukuran").notNull(),
    status: statusFoto("status").notNull().default("tampil"),
    dibuatPada: waktu("dibuat_pada").notNull(),
    dihapusPada: waktu("dihapus_pada"),
  },
  (t) => [
    index("foto_jamaah_tempat_idx").on(t.tempatId, t.dibuatPada),
    index("foto_jamaah_pengunggah_idx").on(t.pengunggahId, t.dibuatPada),
  ],
);

export const alasanLaporan = pgEnum("alasan_laporan", ["tidak_pantas", "spam"]);
export const statusLaporan = pgEnum("status_laporan", ["menunggu", "ditinjau"]);

/** Laporan: tanda dari Pengguna bahwa sebuah Foto Jamaah tidak pantas atau spam. */
export const laporan = pgTable(
  "laporan",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fotoId: uuid("foto_id")
      .notNull()
      .references(() => fotoJamaah.id, { onDelete: "cascade" }),
    pelaporId: text("pelapor_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    alasan: alasanLaporan("alasan").notNull(),
    catatan: text("catatan"),
    status: statusLaporan("status").notNull().default("menunggu"),
    dibuatPada: waktu("dibuat_pada").notNull(),
    ditinjauPada: waktu("ditinjau_pada"),
  },
  (t) => [
    unique("laporan_sekali_per_pelapor").on(t.fotoId, t.pelaporId),
    index("laporan_status_idx").on(t.status, t.dibuatPada),
  ],
);

/**
 * Foto Arsip: berkas Wikimedia Commons untuk sebuah Tempat, hasil menelusuri
 * `tempat.referensiCommons`. Gambarnya tidak disimpan; thumbnail diambil dari Commons.
 */
export const fotoArsip = pgTable(
  "foto_arsip",
  {
    tempatId: uuid("tempat_id")
      .notNull()
      .references(() => tempat.id, { onDelete: "cascade" }),
    urutan: integer("urutan").notNull(),
    /** Judul berkas tanpa awalan, misal `Masjid Istiqlal.jpg`. */
    berkas: text("berkas").notNull(),
    /** Halaman deskripsi berkas di Commons. */
    halaman: text("halaman").notNull(),
    pembuat: text("pembuat"),
    lisensi: text("lisensi"),
    lisensiUrl: text("lisensi_url"),
    lebar: integer("lebar").notNull(),
    tinggi: integer("tinggi").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tempatId, t.urutan] })],
);

/**
 * Kapan Foto Arsip sebuah Tempat terakhir disinkronkan, dan dari referensi apa. Referensi
 * yang berubah (impor ulang, Usulan Edit) membuat Tempat itu disinkronkan lagi.
 */
export const sinkronFotoArsip = pgTable("sinkron_foto_arsip", {
  tempatId: uuid("tempat_id")
    .primaryKey()
    .references(() => tempat.id, { onDelete: "cascade" }),
  referensi: text("referensi").notNull(),
  disinkronPada: waktu("disinkron_pada").notNull(),
});

/** `menunggu` persetujuan Admin; hanya `disetujui` yang tampil. */
export const statusFotoPemateri = pgEnum("status_foto_pemateri", [
  "menunggu",
  "disetujui",
  "ditolak",
]);

/**
 * Foto Pemateri usulan Pengguna. Baru tampil setelah disetujui Admin; yang tampil adalah
 * yang terakhir disetujui. Berkas yang ditolak dihapus dari PhotoStorage.
 */
export const fotoPemateri = pgTable(
  "foto_pemateri",
  {
    id: uuid("id").primaryKey(),
    pemateriId: uuid("pemateri_id")
      .notNull()
      .references(() => pemateri.id, { onDelete: "cascade" }),
    pengunggahId: text("pengunggah_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    /** Kunci berkas di PhotoStorage. */
    kunci: text("kunci").notNull().unique(),
    lebar: integer("lebar").notNull(),
    tinggi: integer("tinggi").notNull(),
    ukuran: integer("ukuran").notNull(),
    status: statusFotoPemateri("status").notNull().default("menunggu"),
    dibuatPada: waktu("dibuat_pada").notNull(),
    diputuskanPada: waktu("diputuskan_pada"),
  },
  (t) => [
    index("foto_pemateri_pemateri_idx").on(t.pemateriId, t.status),
    index("foto_pemateri_status_idx").on(t.status, t.dibuatPada),
    // Satu foto menunggu per Pengguna per Pemateri.
    uniqueIndex("foto_pemateri_satu_menunggu")
      .on(t.pemateriId, t.pengunggahId)
      .where(sql`${t.status} = 'menunggu'`),
  ],
);
