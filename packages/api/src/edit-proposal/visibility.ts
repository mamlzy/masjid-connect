import { lectures, places, editProposals } from "@workspace/db";
import { and, inArray, sql } from "drizzle-orm";

import {
  notOnHoldProposal,
  PUBLIC_STATUSES,
  VISIBLE_LECTURE_AND_PLACE,
  VISIBLE_PLACE,
} from "../visibility.ts";

/**
 * Edit Proposals that may be shown publicly: Proposed or Verified, not Proposed by an On Hold account,
 * and the edited Lecture/Place is still visible (Edit Proposals on a Discontinued Lecture
 * disappear with it).
 */
export const VISIBLE_EDIT_PROPOSAL = and(
  inArray(editProposals.status, PUBLIC_STATUSES),
  notOnHoldProposal(editProposals),
  sql`(EXISTS (
    SELECT 1 FROM ${lectures} INNER JOIN ${places} ON ${places.id} = ${lectures.placeId}
    WHERE ${lectures.id} = ${editProposals.lectureId} AND ${VISIBLE_LECTURE_AND_PLACE}
  ) OR EXISTS (
    SELECT 1 FROM ${places} WHERE ${places.id} = ${editProposals.placeId} AND ${VISIBLE_PLACE}
  ))`,
)!;
