import { pgEnum, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import { JENIS_LENCANA } from "../lencana.ts";
import { pengguna } from "./pengguna.ts";

export const jenisLencana = pgEnum("jenis_lencana", JENIS_LENCANA);

/**
 * Lencana yang sudah diraih. Ditulis sekali saat syaratnya terpenuhi dan tidak pernah
 * dihapus, jadi Lencana tetap ada walau kontribusinya kemudian berkurang (foto dihapus,
 * Kajian Berhenti).
 */
export const lencana = pgTable(
  "lencana",
  {
    penggunaId: text("pengguna_id")
      .notNull()
      .references(() => pengguna.id, { onDelete: "cascade" }),
    jenis: jenisLencana("jenis").notNull(),
    diraihPada: timestamp("diraih_pada", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.penggunaId, t.jenis] })],
);
