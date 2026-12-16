import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./pengguna.ts";

/** Kinds of data that can receive a Confirmation (ADR 0005). */
export const confirmationTargetKind = pgEnum("confirmation_target_kind", [
  "lecture",
  "place",
  "speaker",
  "exception",
  "edit_proposal",
]);
export const confirmationVerdict = pgEnum("confirmation_verdict", ["correct", "incorrect"]);

/**
 * Confirmation: one User's vote on one proposal. One row per User per target (can be
 * changed). The target is generic (`targetKind` + `targetId`), so there is no FK to it.
 */
export const confirmations = pgTable(
  "confirmations",
  {
    targetKind: confirmationTargetKind("target_kind").notNull(),
    targetId: uuid("target_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    verdict: confirmationVerdict("verdict").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.targetKind, t.targetId, t.userId] }),
    index("confirmations_user_idx").on(t.userId),
  ],
);

/**
 * Settings an Admin can change. A single row (`id` is always true); without a row the
 * column defaults apply.
 */
export const settings = pgTable(
  "settings",
  {
    id: boolean("id").primaryKey().default(true),
    /** Verified needs at least this many correct Confirmations ... */
    confirmationThreshold: integer("confirmation_threshold").notNull().default(3),
    /** ... and a net score (correct − incorrect) of at least this. Rejected at score ≤ −threshold. */
    scoreThreshold: integer("score_threshold").notNull().default(3),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("settings_single_row", sql`${t.id}`),
    check(
      "settings_thresholds_positive",
      sql`${t.confirmationThreshold} >= 1 AND ${t.scoreThreshold} >= 1`,
    ),
  ],
);
