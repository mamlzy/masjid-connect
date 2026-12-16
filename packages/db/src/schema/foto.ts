import { sql } from "drizzle-orm";
import {
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { lectures, speakers } from "./kajian.ts";
import { users } from "./pengguna.ts";
import { places } from "./tempat.ts";

const at = (name: string) => timestamp(name, { withTimezone: true });

/** `removed`: removed by an Admin (its file is deleted from PhotoStorage too). */
export const communityPhotoStatus = pgEnum("community_photo_status", ["visible", "removed"]);

/**
 * Community Photo: a photo of a Place (optionally tied to a Lecture) uploaded by a User.
 * The file lives in PhotoStorage under `storageKey`; this table only holds the reference.
 */
export const communityPhotos = pgTable(
  "community_photos",
  {
    id: uuid("id").primaryKey(),
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    lectureId: uuid("lecture_id").references(() => lectures.id, { onDelete: "set null" }),
    uploaderId: text("uploader_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** File key in PhotoStorage. */
    storageKey: text("storage_key").notNull().unique(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    /** Size of the stored file, in bytes. */
    sizeBytes: integer("size_bytes").notNull(),
    status: communityPhotoStatus("status").notNull().default("visible"),
    createdAt: at("created_at").notNull(),
    removedAt: at("removed_at"),
  },
  (t) => [
    index("community_photos_place_idx").on(t.placeId, t.createdAt),
    index("community_photos_uploader_idx").on(t.uploaderId, t.createdAt),
  ],
);

export const reportReason = pgEnum("report_reason", ["inappropriate", "spam"]);
export const reportStatus = pgEnum("report_status", ["open", "reviewed"]);

/** Report: a User's flag that a Community Photo is inappropriate or spam. */
export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    photoId: uuid("photo_id")
      .notNull()
      .references(() => communityPhotos.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: reportReason("reason").notNull(),
    note: text("note"),
    status: reportStatus("status").notNull().default("open"),
    createdAt: at("created_at").notNull(),
    reviewedAt: at("reviewed_at"),
  },
  (t) => [
    unique("reports_once_per_reporter").on(t.photoId, t.reporterId),
    index("reports_status_idx").on(t.status, t.createdAt),
  ],
);

/**
 * Archive Photo: a Wikimedia Commons file for a Place, found by following
 * `places.commonsRef`. The image is not stored; thumbnails are fetched from Commons.
 */
export const archivePhotos = pgTable(
  "archive_photos",
  {
    placeId: uuid("place_id")
      .notNull()
      .references(() => places.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    /** File title without prefix, e.g. `Masjid Istiqlal.jpg`. */
    fileName: text("file_name").notNull(),
    /** The file's description page on Commons. */
    pageUrl: text("page_url").notNull(),
    author: text("author"),
    license: text("license"),
    licenseUrl: text("license_url"),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
  },
  (t) => [primaryKey({ columns: [t.placeId, t.position] })],
);

/**
 * When a Place's Archive Photos were last synced, and from which reference. A changed
 * reference (re-import, Edit Proposal) makes that Place sync again.
 */
export const archivePhotoSyncs = pgTable("archive_photo_syncs", {
  placeId: uuid("place_id")
    .primaryKey()
    .references(() => places.id, { onDelete: "cascade" }),
  commonsRef: text("commons_ref").notNull(),
  syncedAt: at("synced_at").notNull(),
});

/**
 * Admin approval flow, separate from Verified (Confirmations play no part): `pending`
 * until an Admin decides, and only `approved` photos are shown. Do not "fix" these values
 * to proposed/verified/rejected.
 */
export const speakerPhotoStatus = pgEnum("speaker_photo_status", [
  "pending",
  "approved",
  "rejected",
]);

/**
 * Speaker Photo proposed by a User. Shown only once an Admin approves it; the one shown is
 * the latest approved. Rejected files are deleted from PhotoStorage.
 */
export const speakerPhotos = pgTable(
  "speaker_photos",
  {
    id: uuid("id").primaryKey(),
    speakerId: uuid("speaker_id")
      .notNull()
      .references(() => speakers.id, { onDelete: "cascade" }),
    uploaderId: text("uploader_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** File key in PhotoStorage. */
    storageKey: text("storage_key").notNull().unique(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    status: speakerPhotoStatus("status").notNull().default("pending"),
    createdAt: at("created_at").notNull(),
    decidedAt: at("decided_at"),
  },
  (t) => [
    index("speaker_photos_speaker_idx").on(t.speakerId, t.status),
    index("speaker_photos_status_idx").on(t.status, t.createdAt),
    // One pending photo per User per Speaker.
    uniqueIndex("speaker_photos_one_pending")
      .on(t.speakerId, t.uploaderId)
      .where(sql`${t.status} = 'pending'`),
  ],
);
