import { lectures, places, editProposals } from "@workspace/db";
import { and, ne, sql } from "drizzle-orm";

import { notOnHoldProposal, VISIBLE_LECTURE_AND_PLACE, VISIBLE_PLACE } from "../visibility.ts";

/**
 * Usulan Edit yang boleh tampil ke publik: bukan Ditolak, bukan Usulan akun Ditahan, dan
 * Kajian/Tempat yang diedit masih tampil (Usulan Edit atas Kajian Berhenti ikut hilang).
 */
export const VISIBLE_EDIT_PROPOSAL = and(
  ne(editProposals.status, "rejected"),
  notOnHoldProposal(editProposals),
  sql`(EXISTS (
    SELECT 1 FROM ${lectures} INNER JOIN ${places} ON ${places.id} = ${lectures.placeId}
    WHERE ${lectures.id} = ${editProposals.lectureId} AND ${VISIBLE_LECTURE_AND_PLACE}
  ) OR EXISTS (
    SELECT 1 FROM ${places} WHERE ${places.id} = ${editProposals.placeId} AND ${VISIBLE_PLACE}
  ))`,
)!;
