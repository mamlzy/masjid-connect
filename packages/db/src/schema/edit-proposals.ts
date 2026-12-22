import type { Pattern, LectureTiming } from "@workspace/schedule";
import { sql } from "drizzle-orm";
import { check, index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { lectures } from "./lectures.ts";
import { places } from "./places.ts";
import { users } from "./users.ts";

export const editProposalStatus = pgEnum("edit_proposal_status", [
  "proposed",
  "verified",
  "rejected",
  "withdrawn",
]);

/**
 * Lecture fields proposed to change, keyed like the `lectures` columns. `discontinue`
 * stands alone (the Lecture no longer takes place).
 */
export type LectureChanges =
  | { discontinue: true }
  | {
      discontinue?: never;
      pattern?: Pattern;
      timing?: LectureTiming;
      title?: string;
      topic?: string | null;
      audience?: "general" | "women" | "men";
      /** null = cleared. */
      livestreamUrl?: string | null;
      /** null = cleared. */
      notes?: string | null;
      /** Replacement regular Speakers, ordered (Speaker ids). */
      speakerIds?: string[];
    };

/** Place fields proposed to change, keyed like the `places` columns. */
export interface PlaceChanges {
  name?: string;
  kind?: "mosque" | "musalla" | "building" | "open_space";
  /** Address or landmark; null = cleared. */
  address?: string | null;
  location?: { lng: number; lat: number };
  facilities?: (
    | "motorcycle_parking"
    | "car_parking"
    | "womens_area"
    | "air_conditioning"
    | "ablution_area"
  )[];
}

export type ProposedChanges = LectureChanges | PlaceChanges;

/**
 * Edit Proposal: a proposed permanent change to one Lecture or one Place. The old data
 * stays in effect until this Edit Proposal is Verified; then `changes` is applied.
 */
export const editProposals = pgTable(
  "edit_proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Exactly one of `lectureId`/`placeId` is set. */
    lectureId: uuid("lecture_id").references(() => lectures.id, { onDelete: "cascade" }),
    placeId: uuid("place_id").references(() => places.id, { onDelete: "cascade" }),
    changes: jsonb("changes").$type<ProposedChanges>().notNull(),
    status: editProposalStatus("status").notNull().default("proposed"),
    proposerId: text("proposer_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("edit_proposals_lecture_idx").on(t.lectureId),
    index("edit_proposals_place_idx").on(t.placeId),
    check("edit_proposals_one_target", sql`(${t.lectureId} IS NULL) <> (${t.placeId} IS NULL)`),
  ],
);
