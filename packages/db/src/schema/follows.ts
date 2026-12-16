import type { DateOption } from "@workspace/schedule";
import { date, index, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { lectures, speakers } from "./lectures.ts";
import { places } from "./places.ts";
import { users } from "./users.ts";

const at = (name: string) => timestamp(name, { withTimezone: true });

/** Follow Speaker: their Occurrences show up in My Lectures. */
export const speakerFollows = pgTable(
  "speaker_follows",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    speakerId: uuid("speaker_id")
      .notNull()
      .references(() => speakers.id, { onDelete: "cascade" }),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.speakerId] }),
    index("speaker_follows_speaker_idx").on(t.speakerId),
  ],
);

/** Follow Place: Occurrences at that Place show up in My Lectures. */
export const placeFollows = pgTable(
  "place_follows",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.placeId] }),
    index("place_follows_place_idx").on(t.placeId),
  ],
);

/** Attendance: a User's private record of attending one Occurrence. Never public. */
export const attendances = pgTable(
  "attendances",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lectureId: uuid("lecture_id")
      .notNull()
      .references(() => lectures.id, { onDelete: "cascade" }),
    /** Occurrence date, Place-local. */
    occurrenceDate: date("occurrence_date", { mode: "string" }).$type<DateOption>().notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lectureId, t.occurrenceDate] })],
);
