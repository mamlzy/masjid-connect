import { kajian, tempat, usulanEdit } from "@workspace/db";
import { and, ne, sql } from "drizzle-orm";

import { bukanUsulanDitahan, KAJIAN_DAN_TEMPAT_TAMPIL, TEMPAT_TAMPIL } from "../tampil.ts";

/**
 * Usulan Edit yang boleh tampil ke publik: bukan Ditolak, bukan Usulan akun Ditahan, dan
 * Kajian/Tempat yang diedit masih tampil (Usulan Edit atas Kajian Berhenti ikut hilang).
 */
export const USULAN_EDIT_TAMPIL = and(
  ne(usulanEdit.status, "ditolak"),
  bukanUsulanDitahan(usulanEdit),
  sql`(EXISTS (
    SELECT 1 FROM ${kajian} INNER JOIN ${tempat} ON ${tempat.id} = ${kajian.tempatId}
    WHERE ${kajian.id} = ${usulanEdit.kajianId} AND ${KAJIAN_DAN_TEMPAT_TAMPIL}
  ) OR EXISTS (
    SELECT 1 FROM ${tempat} WHERE ${tempat.id} = ${usulanEdit.tempatId} AND ${TEMPAT_TAMPIL}
  ))`,
)!;
