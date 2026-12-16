import { lectures, places, editProposals } from "@workspace/db";
import { and, ne, sql } from "drizzle-orm";

import { bukanUsulanDitahan, KAJIAN_DAN_TEMPAT_TAMPIL, TEMPAT_TAMPIL } from "../tampil.ts";

/**
 * Usulan Edit yang boleh tampil ke publik: bukan Ditolak, bukan Usulan akun Ditahan, dan
 * Kajian/Tempat yang diedit masih tampil (Usulan Edit atas Kajian Berhenti ikut hilang).
 */
export const USULAN_EDIT_TAMPIL = and(
  ne(editProposals.status, "rejected"),
  bukanUsulanDitahan(editProposals),
  sql`(EXISTS (
    SELECT 1 FROM ${lectures} INNER JOIN ${places} ON ${places.id} = ${lectures.placeId}
    WHERE ${lectures.id} = ${editProposals.lectureId} AND ${KAJIAN_DAN_TEMPAT_TAMPIL}
  ) OR EXISTS (
    SELECT 1 FROM ${places} WHERE ${places.id} = ${editProposals.placeId} AND ${TEMPAT_TAMPIL}
  ))`,
)!;
