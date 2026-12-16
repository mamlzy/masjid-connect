import { pgEnum, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

import { JENIS_LENCANA } from "../lencana.ts";
import { users } from "./pengguna.ts";

export const badgeKind = pgEnum("badge_kind", JENIS_LENCANA);

/**
 * Badges earned. Written once when the requirement is met and never deleted, so a Badge
 * stays even if the contributions later shrink (photo removed, Lecture discontinued).
 */
export const badges = pgTable(
  "badges",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: badgeKind("kind").notNull(),
    earnedAt: timestamp("earned_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);
