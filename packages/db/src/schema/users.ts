import { sql } from "drizzle-orm";
import { boolean, index, integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { CITY_IDS, THEMES } from "../cities.ts";
import type { NotificationKind } from "../notifications.ts";

export const userCity = pgEnum("user_city", CITY_IDS);
export const userTheme = pgEnum("user_theme", THEMES);

const at = (name: string) => timestamp(name, { withTimezone: true });

/**
 * User (see GLOSSARY.md). This is better-auth's `users` table with its native columns
 * (name, image, created_at, updated_at); the rest are ours. The Admin role is not stored;
 * it comes from the email list in the server config.
 */
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  /** Full name from Google. Never shown publicly; use `displayName`. */
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  /** Google profile photo. Never returned by any procedure. */
  image: text("image"),
  displayName: text("display_name").notNull(),
  onHold: boolean("on_hold").notNull().default(false),
  /** An Admin reviewed this On Hold account and kept it on hold. */
  holdUpheld: boolean("hold_upheld").notNull().default(false),
  /**
   * Number of Rejected proposals when an Admin last restored this account. Rejections
   * before the restore no longer count towards the On Hold rule.
   */
  rejectedCountAtRestore: integer("rejected_count_at_restore").notNull().default(0),
  /** Number of Community Photos removed by an Admin when this account was last restored (as above). */
  removedPhotoCountAtRestore: integer("removed_photo_count_at_restore").notNull().default(0),
  city: userCity("city"),
  theme: userTheme("theme").notNull().default("system"),
  /** Push notification kinds the User turned off; all are on by default. */
  mutedNotificationKinds: text("muted_notification_kinds")
    .$type<NotificationKind>()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  /** Account creation time, for the new-account limit (< 24 hours). */
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

/** better-auth login session (infrastructure). */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: at("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

/** better-auth login provider account (Google) (infrastructure). */
export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: at("access_token_expires_at"),
    refreshTokenExpiresAt: at("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index("accounts_user_id_idx").on(t.userId)],
);

/** better-auth short-lived tokens, e.g. OAuth state (infrastructure). */
export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);
