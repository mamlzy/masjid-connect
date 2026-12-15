CREATE TYPE "tipe_osm" AS ENUM('node', 'way', 'relation');--> statement-breakpoint
CREATE TABLE "impor_osm" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"waktu" timestamp with time zone NOT NULL,
	"sumber" text NOT NULL,
	"dibuat" integer NOT NULL,
	"diperbarui" integer NOT NULL,
	"disembunyikan" integer NOT NULL,
	"dilewati" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tempat" DROP CONSTRAINT "tempat_osm_id_key";--> statement-breakpoint
ALTER TABLE "tempat" ADD COLUMN "osm_tipe" "tipe_osm";--> statement-breakpoint
ALTER TABLE "tempat" ADD COLUMN "osm_terakhir_dilihat" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tempat" ADD COLUMN "referensi_commons" text;--> statement-breakpoint
ALTER TABLE "tempat" ADD COLUMN "kolom_dikoreksi" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "tempat" ADD COLUMN "tersembunyi" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tempat" ADD CONSTRAINT "tempat_osm_unik" UNIQUE("osm_tipe","osm_id");