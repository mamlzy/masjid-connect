CREATE TYPE "osm_element_type" AS ENUM('node', 'way', 'relation');--> statement-breakpoint
CREATE TYPE "place_facility" AS ENUM('motorcycle_parking', 'car_parking', 'womens_area', 'air_conditioning', 'ablution_area');--> statement-breakpoint
CREATE TYPE "place_kind" AS ENUM('mosque', 'musalla', 'building', 'open_space');--> statement-breakpoint
CREATE TYPE "place_status" AS ENUM('proposed', 'verified', 'rejected');--> statement-breakpoint
CREATE TYPE "place_time_zone" AS ENUM('WIB', 'WITA', 'WIT');--> statement-breakpoint
CREATE TYPE "user_city" AS ENUM('jakarta', 'bogor', 'depok', 'tangerang', 'bekasi', 'bandung');--> statement-breakpoint
CREATE TYPE "user_theme" AS ENUM('system', 'light', 'dark');--> statement-breakpoint
CREATE TYPE "exception_kind" AS ENUM('cancelled', 'speaker_changed', 'time_changed');--> statement-breakpoint
CREATE TYPE "exception_status" AS ENUM('proposed', 'verified', 'rejected');--> statement-breakpoint
CREATE TYPE "lecture_audience" AS ENUM('general', 'women', 'men');--> statement-breakpoint
CREATE TYPE "lecture_kind" AS ENUM('recurring', 'one_off');--> statement-breakpoint
CREATE TYPE "lecture_status" AS ENUM('proposed', 'verified', 'rejected', 'discontinued');--> statement-breakpoint
CREATE TYPE "speaker_gender" AS ENUM('male', 'female');--> statement-breakpoint
CREATE TYPE "speaker_status" AS ENUM('proposed', 'verified', 'rejected');--> statement-breakpoint
CREATE TYPE "confirmation_target_kind" AS ENUM('lecture', 'place', 'speaker', 'exception', 'edit_proposal');--> statement-breakpoint
CREATE TYPE "confirmation_verdict" AS ENUM('correct', 'incorrect');--> statement-breakpoint
CREATE TYPE "notification_kind" AS ENUM('exception', 'reminder', 'verified', 'new_lecture');--> statement-breakpoint
CREATE TYPE "notification_status" AS ENUM('queued', 'sent', 'skipped', 'failed');--> statement-breakpoint
CREATE TYPE "edit_proposal_status" AS ENUM('proposed', 'verified', 'rejected');--> statement-breakpoint
CREATE TYPE "community_photo_status" AS ENUM('visible', 'removed');--> statement-breakpoint
CREATE TYPE "report_reason" AS ENUM('inappropriate', 'spam');--> statement-breakpoint
CREATE TYPE "report_status" AS ENUM('open', 'reviewed');--> statement-breakpoint
CREATE TYPE "speaker_photo_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "badge_kind" AS ENUM('first_step', 'pathfinder', 'watchful_eye', 'scribe', 'photographer', 'news_keeper');--> statement-breakpoint
CREATE TABLE "places" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"kind" "place_kind" NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"location" geometry(point,4326) NOT NULL,
	"time_zone" "place_time_zone" NOT NULL,
	"status" "place_status" DEFAULT 'proposed'::"place_status" NOT NULL,
	"facilities" "place_facility"[] DEFAULT '{}'::"place_facility"[] NOT NULL,
	"proposer_id" text,
	"osm_type" "osm_element_type",
	"osm_id" bigint,
	"osm_last_seen_at" timestamp with time zone,
	"commons_ref" text,
	"corrected_fields" text[] DEFAULT '{}'::text[] NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "places_osm_unique" UNIQUE("osm_type","osm_id")
);
--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" text PRIMARY KEY,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"email" text NOT NULL UNIQUE,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"display_name" text NOT NULL,
	"on_hold" boolean DEFAULT false NOT NULL,
	"hold_upheld" boolean DEFAULT false NOT NULL,
	"rejected_count_at_restore" integer DEFAULT 0 NOT NULL,
	"removed_photo_count_at_restore" integer DEFAULT 0 NOT NULL,
	"city" "user_city",
	"theme" "user_theme" DEFAULT 'system'::"user_theme" NOT NULL,
	"muted_notification_kinds" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" text PRIMARY KEY,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"lecture_id" uuid NOT NULL,
	"occurrence_date" date NOT NULL,
	"kind" "exception_kind" NOT NULL,
	"speaker_ids" uuid[],
	"time" text,
	"status" "exception_status" DEFAULT 'proposed'::"exception_status" NOT NULL,
	"proposer_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exceptions_values_match_kind" CHECK (("kind" = 'speaker_changed') = ("speaker_ids" IS NOT NULL)
        AND ("kind" = 'time_changed') = ("time" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "lecture_speakers" (
	"lecture_id" uuid,
	"speaker_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "lecture_speakers_pkey" PRIMARY KEY("lecture_id","speaker_id")
);
--> statement-breakpoint
CREATE TABLE "lectures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"place_id" uuid NOT NULL,
	"kind" "lecture_kind" NOT NULL,
	"pattern" jsonb NOT NULL,
	"timing" jsonb NOT NULL,
	"title" text NOT NULL,
	"topic" text,
	"audience" "lecture_audience" DEFAULT 'general'::"lecture_audience" NOT NULL,
	"livestream_url" text,
	"notes" text,
	"status" "lecture_status" DEFAULT 'proposed'::"lecture_status" NOT NULL,
	"proposer_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lectures_kind_matches_pattern" CHECK (("kind" = 'one_off') = ("pattern"->>'kind' = 'one_off'))
);
--> statement-breakpoint
CREATE TABLE "speakers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" text NOT NULL,
	"honorific" text,
	"gender" "speaker_gender" NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"links" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" "speaker_status" DEFAULT 'proposed'::"speaker_status" NOT NULL,
	"proposer_id" text,
	"merged_into_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendances" (
	"user_id" text,
	"lecture_id" uuid,
	"occurrence_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendances_pkey" PRIMARY KEY("user_id","lecture_id","occurrence_date")
);
--> statement-breakpoint
CREATE TABLE "place_follows" (
	"user_id" text,
	"place_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "place_follows_pkey" PRIMARY KEY("user_id","place_id")
);
--> statement-breakpoint
CREATE TABLE "speaker_follows" (
	"user_id" text,
	"speaker_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "speaker_follows_pkey" PRIMARY KEY("user_id","speaker_id")
);
--> statement-breakpoint
CREATE TABLE "confirmations" (
	"target_kind" "confirmation_target_kind",
	"target_id" uuid,
	"user_id" text,
	"verdict" "confirmation_verdict" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "confirmations_pkey" PRIMARY KEY("target_kind","target_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" boolean PRIMARY KEY DEFAULT true,
	"confirmation_threshold" integer DEFAULT 3 NOT NULL,
	"score_threshold" integer DEFAULT 3 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settings_single_row" CHECK ("id"),
	CONSTRAINT "settings_thresholds_positive" CHECK ("confirmation_threshold" >= 1 AND "score_threshold" >= 1)
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"kind" "notification_kind" NOT NULL,
	"dedupe_key" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"url" text NOT NULL,
	"status" "notification_status" DEFAULT 'queued'::"notification_status" NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "notifications_user_dedupe_key" UNIQUE("user_id","dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"endpoint" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "osm_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"ran_at" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"created" integer NOT NULL,
	"updated" integer NOT NULL,
	"hidden" integer NOT NULL,
	"skipped" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "edit_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"lecture_id" uuid,
	"place_id" uuid,
	"changes" jsonb NOT NULL,
	"status" "edit_proposal_status" DEFAULT 'proposed'::"edit_proposal_status" NOT NULL,
	"proposer_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "edit_proposals_one_target" CHECK (("lecture_id" IS NULL) <> ("place_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "archive_photo_syncs" (
	"place_id" uuid PRIMARY KEY,
	"commons_ref" text NOT NULL,
	"synced_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "archive_photos" (
	"place_id" uuid,
	"position" integer,
	"file_name" text NOT NULL,
	"page_url" text NOT NULL,
	"author" text,
	"license" text,
	"license_url" text,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	CONSTRAINT "archive_photos_pkey" PRIMARY KEY("place_id","position")
);
--> statement-breakpoint
CREATE TABLE "community_photos" (
	"id" uuid PRIMARY KEY,
	"place_id" uuid NOT NULL,
	"lecture_id" uuid,
	"uploader_id" text NOT NULL,
	"storage_key" text NOT NULL UNIQUE,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"size_bytes" integer NOT NULL,
	"status" "community_photo_status" DEFAULT 'visible'::"community_photo_status" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"removed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"photo_id" uuid NOT NULL,
	"reporter_id" text NOT NULL,
	"reason" "report_reason" NOT NULL,
	"note" text,
	"status" "report_status" DEFAULT 'open'::"report_status" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "reports_once_per_reporter" UNIQUE("photo_id","reporter_id")
);
--> statement-breakpoint
CREATE TABLE "speaker_photos" (
	"id" uuid PRIMARY KEY,
	"speaker_id" uuid NOT NULL,
	"uploader_id" text NOT NULL,
	"storage_key" text NOT NULL UNIQUE,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"size_bytes" integer NOT NULL,
	"status" "speaker_photo_status" DEFAULT 'pending'::"speaker_photo_status" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "badges" (
	"user_id" text,
	"kind" "badge_kind",
	"earned_at" timestamp with time zone NOT NULL,
	CONSTRAINT "badges_pkey" PRIMARY KEY("user_id","kind")
);
--> statement-breakpoint
CREATE INDEX "places_location_gist" ON "places" USING gist ("location");--> statement-breakpoint
CREATE INDEX "places_location_geog_gist" ON "places" USING gist (("location"::geography));--> statement-breakpoint
CREATE INDEX "places_name_trgm" ON "places" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "accounts_user_id_idx" ON "accounts" ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" ("user_id");--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications" ("identifier");--> statement-breakpoint
CREATE INDEX "exceptions_lecture_date_idx" ON "exceptions" ("lecture_id","occurrence_date");--> statement-breakpoint
CREATE INDEX "lecture_speakers_speaker_idx" ON "lecture_speakers" ("speaker_id");--> statement-breakpoint
CREATE INDEX "lectures_place_idx" ON "lectures" ("place_id");--> statement-breakpoint
CREATE INDEX "speakers_name_trgm" ON "speakers" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "place_follows_place_idx" ON "place_follows" ("place_id");--> statement-breakpoint
CREATE INDEX "speaker_follows_speaker_idx" ON "speaker_follows" ("speaker_id");--> statement-breakpoint
CREATE INDEX "confirmations_user_idx" ON "confirmations" ("user_id");--> statement-breakpoint
CREATE INDEX "notifications_status_idx" ON "notifications" ("status");--> statement-breakpoint
CREATE INDEX "notifications_user_processed_idx" ON "notifications" ("user_id","processed_at");--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions" ("user_id");--> statement-breakpoint
CREATE INDEX "edit_proposals_lecture_idx" ON "edit_proposals" ("lecture_id");--> statement-breakpoint
CREATE INDEX "edit_proposals_place_idx" ON "edit_proposals" ("place_id");--> statement-breakpoint
CREATE INDEX "community_photos_place_idx" ON "community_photos" ("place_id","created_at");--> statement-breakpoint
CREATE INDEX "community_photos_uploader_idx" ON "community_photos" ("uploader_id","created_at");--> statement-breakpoint
CREATE INDEX "reports_status_idx" ON "reports" ("status","created_at");--> statement-breakpoint
CREATE INDEX "speaker_photos_speaker_idx" ON "speaker_photos" ("speaker_id","status");--> statement-breakpoint
CREATE INDEX "speaker_photos_status_idx" ON "speaker_photos" ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "speaker_photos_one_pending" ON "speaker_photos" ("speaker_id","uploader_id") WHERE "status" = 'pending';--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_proposer_id_users_id_fkey" FOREIGN KEY ("proposer_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "exceptions" ADD CONSTRAINT "exceptions_lecture_id_lectures_id_fkey" FOREIGN KEY ("lecture_id") REFERENCES "lectures"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "exceptions" ADD CONSTRAINT "exceptions_proposer_id_users_id_fkey" FOREIGN KEY ("proposer_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "lecture_speakers" ADD CONSTRAINT "lecture_speakers_lecture_id_lectures_id_fkey" FOREIGN KEY ("lecture_id") REFERENCES "lectures"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lecture_speakers" ADD CONSTRAINT "lecture_speakers_speaker_id_speakers_id_fkey" FOREIGN KEY ("speaker_id") REFERENCES "speakers"("id");--> statement-breakpoint
ALTER TABLE "lectures" ADD CONSTRAINT "lectures_place_id_places_id_fkey" FOREIGN KEY ("place_id") REFERENCES "places"("id");--> statement-breakpoint
ALTER TABLE "lectures" ADD CONSTRAINT "lectures_proposer_id_users_id_fkey" FOREIGN KEY ("proposer_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "speakers" ADD CONSTRAINT "speakers_proposer_id_users_id_fkey" FOREIGN KEY ("proposer_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "speakers" ADD CONSTRAINT "speakers_merged_into_id_speakers_id_fkey" FOREIGN KEY ("merged_into_id") REFERENCES "speakers"("id");--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_lecture_id_lectures_id_fkey" FOREIGN KEY ("lecture_id") REFERENCES "lectures"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "place_follows" ADD CONSTRAINT "place_follows_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "place_follows" ADD CONSTRAINT "place_follows_place_id_places_id_fkey" FOREIGN KEY ("place_id") REFERENCES "places"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "speaker_follows" ADD CONSTRAINT "speaker_follows_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "speaker_follows" ADD CONSTRAINT "speaker_follows_speaker_id_speakers_id_fkey" FOREIGN KEY ("speaker_id") REFERENCES "speakers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "confirmations" ADD CONSTRAINT "confirmations_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "edit_proposals" ADD CONSTRAINT "edit_proposals_lecture_id_lectures_id_fkey" FOREIGN KEY ("lecture_id") REFERENCES "lectures"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "edit_proposals" ADD CONSTRAINT "edit_proposals_place_id_places_id_fkey" FOREIGN KEY ("place_id") REFERENCES "places"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "edit_proposals" ADD CONSTRAINT "edit_proposals_proposer_id_users_id_fkey" FOREIGN KEY ("proposer_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "archive_photo_syncs" ADD CONSTRAINT "archive_photo_syncs_place_id_places_id_fkey" FOREIGN KEY ("place_id") REFERENCES "places"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "archive_photos" ADD CONSTRAINT "archive_photos_place_id_places_id_fkey" FOREIGN KEY ("place_id") REFERENCES "places"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "community_photos" ADD CONSTRAINT "community_photos_place_id_places_id_fkey" FOREIGN KEY ("place_id") REFERENCES "places"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "community_photos" ADD CONSTRAINT "community_photos_lecture_id_lectures_id_fkey" FOREIGN KEY ("lecture_id") REFERENCES "lectures"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "community_photos" ADD CONSTRAINT "community_photos_uploader_id_users_id_fkey" FOREIGN KEY ("uploader_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_photo_id_community_photos_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "community_photos"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporter_id_users_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "speaker_photos" ADD CONSTRAINT "speaker_photos_speaker_id_speakers_id_fkey" FOREIGN KEY ("speaker_id") REFERENCES "speakers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "speaker_photos" ADD CONSTRAINT "speaker_photos_uploader_id_users_id_fkey" FOREIGN KEY ("uploader_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "badges" ADD CONSTRAINT "badges_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;