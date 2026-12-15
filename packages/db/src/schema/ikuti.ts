import type { Tanggal } from "@workspace/jadwal";
import { date, index, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { kajian, pemateri } from "./kajian.ts";
import { pengguna } from "./pengguna.ts";
import { tempat } from "./tempat.ts";

const waktu = (name: string) => timestamp(name, { withTimezone: true });

/** Ikuti Pemateri: Sesi-nya muncul di Kajianku. */
export const ikutiPemateri = pgTable(
  "ikuti_pemateri",
  {
    penggunaId: text("pengguna_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    pemateriId: uuid("pemateri_id")
      .notNull()
      .references(() => pemateri.id, { onDelete: "cascade" }),
    dibuatPada: waktu("dibuat_pada").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.penggunaId, t.pemateriId] }),
    index("ikuti_pemateri_pemateri_idx").on(t.pemateriId),
  ],
);

/** Ikuti Tempat: Sesi di Tempat itu muncul di Kajianku. */
export const ikutiTempat = pgTable(
  "ikuti_tempat",
  {
    penggunaId: text("pengguna_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    tempatId: uuid("tempat_id")
      .notNull()
      .references(() => tempat.id, { onDelete: "cascade" }),
    dibuatPada: waktu("dibuat_pada").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.penggunaId, t.tempatId] }),
    index("ikuti_tempat_tempat_idx").on(t.tempatId),
  ],
);

/** Kehadiran: catatan pribadi bahwa Pengguna menghadiri satu Sesi. Tidak pernah publik. */
export const kehadiran = pgTable(
  "kehadiran",
  {
    penggunaId: text("pengguna_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    kajianId: uuid("kajian_id")
      .notNull()
      .references(() => kajian.id, { onDelete: "cascade" }),
    /** Tanggal Sesi, lokal Tempat. */
    tanggal: date("tanggal", { mode: "string" }).$type<Tanggal>().notNull(),
    dibuatPada: waktu("dibuat_pada").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.penggunaId, t.kajianId, t.tanggal] })],
);
