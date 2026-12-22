import type { Time, Pattern, LocalDate, LectureTiming } from "@workspace/schedule";
import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

import { places } from "./places.ts";
import { users } from "./users.ts";

export const lectureKind = pgEnum("lecture_kind", ["recurring", "one_off"]);
export const lectureAudience = pgEnum("lecture_audience", ["general", "women", "men"]);
export const lectureStatus = pgEnum("lecture_status", [
  "proposed",
  "verified",
  "rejected",
  "discontinued",
  "withdrawn",
]);
export const speakerGender = pgEnum("speaker_gender", ["male", "female"]);
export const speakerStatus = pgEnum("speaker_status", [
  "proposed",
  "verified",
  "rejected",
  "withdrawn",
]);
export const exceptionKind = pgEnum("exception_kind", [
  "cancelled",
  "speaker_changed",
  "time_changed",
]);
export const exceptionStatus = pgEnum("exception_status", [
  "proposed",
  "verified",
  "rejected",
  "withdrawn",
]);

/**
 * Lecture: its pattern is in the Place's local time (ADR 0004). `pattern` and `timing` store
 * the `Pattern`/`LectureTiming` shapes from @workspace/schedule as they are; Occurrences are
 * computed, never stored.
 */
export const lectures = pgTable(
  "lectures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id),
    /** Recurring or one-off. Always agrees with `pattern.kind` (enforced by a check). */
    kind: lectureKind("kind").notNull(),
    pattern: jsonb("pattern").$type<Pattern>().notNull(),
    timing: jsonb("timing").$type<LectureTiming>().notNull(),
    title: text("title").notNull(),
    /** Topic or book being studied. */
    topic: text("topic"),
    audience: lectureAudience("audience").notNull().default("general"),
    livestreamUrl: text("livestream_url"),
    notes: text("notes"),
    status: lectureStatus("status").notNull().default("proposed"),
    /** Incremented by every correction while Proposed, so a Confirmation is for content that was seen. */
    revision: integer("revision").notNull().default(0),
    /** Proposing User (null for sample/imported data). */
    proposerId: text("proposer_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("lectures_place_idx").on(t.placeId),
    check(
      "lectures_kind_matches_pattern",
      sql`(${t.kind} = 'one_off') = (${t.pattern}->>'kind' = 'one_off')`,
    ),
  ],
);

/** Speaker: a person who teaches Lectures (see GLOSSARY.md). */
export const speakers = pgTable(
  "speakers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** E.g. "Ustadz", "Ustadzah", "Syaikh", "Dr."; null without one. */
    honorific: text("honorific"),
    /** Derived from the honorific, or filled in when it is neutral. Picks the avatar placeholder. */
    gender: speakerGender("gender").notNull(),
    aliases: text("aliases")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Official links (YouTube, Instagram, ...). */
    links: text("links")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    status: speakerStatus("status").notNull().default("proposed"),
    proposerId: text("proposer_id").references(() => users.id),
    /** Set by an Admin merge: this Speaker was merged into another one. */
    mergedIntoId: uuid("merged_into_id").references((): AnyPgColumn => speakers.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("speakers_name_trgm").using("gin", t.name.op("gin_trgm_ops"))],
);

/** A Lecture's regular Speakers (zero, one or more), ordered by `position`. */
export const lectureSpeakers = pgTable(
  "lecture_speakers",
  {
    lectureId: uuid("lecture_id")
      .notNull()
      .references(() => lectures.id, { onDelete: "cascade" }),
    speakerId: uuid("speaker_id")
      .notNull()
      .references(() => speakers.id),
    position: integer("position").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.lectureId, t.speakerId] }),
    index("lecture_speakers_speaker_idx").on(t.speakerId),
  ],
);

/** Exception: a change to one Occurrence (cancelled, speaker changed, time changed). */
export const exceptions = pgTable(
  "exceptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    lectureId: uuid("lecture_id")
      .notNull()
      .references(() => lectures.id, { onDelete: "cascade" }),
    /** Occurrence date, Place-local. */
    occurrenceDate: date("occurrence_date", { mode: "string" }).$type<LocalDate>().notNull(),
    kind: exceptionKind("kind").notNull(),
    /** Replacement Speakers, ordered; only for speaker_changed. */
    speakerIds: uuid("speaker_ids").array(),
    /** New start time `HH:MM`; only for time_changed. */
    time: text("time").$type<Time>(),
    status: exceptionStatus("status").notNull().default("proposed"),
    proposerId: text("proposer_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("exceptions_lecture_date_idx").on(t.lectureId, t.occurrenceDate),
    check(
      "exceptions_values_match_kind",
      sql`(${t.kind} = 'speaker_changed') = (${t.speakerIds} IS NOT NULL)
        AND (${t.kind} = 'time_changed') = (${t.time} IS NOT NULL)`,
    ),
  ],
);
