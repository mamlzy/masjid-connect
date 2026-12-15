CREATE TYPE "jenis_tempat" AS ENUM('masjid', 'musholla', 'gedung', 'ruang_terbuka');--> statement-breakpoint
CREATE TYPE "status_tempat" AS ENUM('usulan', 'terverifikasi', 'ditolak');--> statement-breakpoint
CREATE TYPE "zona_waktu" AS ENUM('WIB', 'WITA', 'WIT');--> statement-breakpoint
CREATE TABLE "tempat" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"jenis" "jenis_tempat" NOT NULL,
	"nama" text NOT NULL,
	"alamat" text,
	"lokasi" geometry(point,4326) NOT NULL,
	"zona_waktu" "zona_waktu" NOT NULL,
	"status" "status_tempat" DEFAULT 'usulan'::"status_tempat" NOT NULL,
	"osm_id" bigint UNIQUE,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "tempat_lokasi_gist" ON "tempat" USING gist ("lokasi");--> statement-breakpoint
CREATE INDEX "tempat_lokasi_geog_gist" ON "tempat" USING gist (("lokasi"::geography));--> statement-breakpoint
CREATE INDEX "tempat_nama_trgm" ON "tempat" USING gin ("nama" gin_trgm_ops);