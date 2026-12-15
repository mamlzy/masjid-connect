CREATE TYPE "alasan_laporan" AS ENUM('tidak_pantas', 'spam');--> statement-breakpoint
CREATE TYPE "status_foto" AS ENUM('tampil', 'dihapus');--> statement-breakpoint
CREATE TYPE "status_laporan" AS ENUM('menunggu', 'ditinjau');--> statement-breakpoint
CREATE TABLE "foto_arsip" (
	"tempat_id" uuid,
	"urutan" integer,
	"berkas" text NOT NULL,
	"halaman" text NOT NULL,
	"pembuat" text,
	"lisensi" text,
	"lisensi_url" text,
	"lebar" integer NOT NULL,
	"tinggi" integer NOT NULL,
	CONSTRAINT "foto_arsip_pkey" PRIMARY KEY("tempat_id","urutan")
);
--> statement-breakpoint
CREATE TABLE "foto_jamaah" (
	"id" uuid PRIMARY KEY,
	"tempat_id" uuid NOT NULL,
	"kajian_id" uuid,
	"pengunggah_id" text NOT NULL,
	"kunci" text NOT NULL UNIQUE,
	"lebar" integer NOT NULL,
	"tinggi" integer NOT NULL,
	"ukuran" integer NOT NULL,
	"status" "status_foto" DEFAULT 'tampil'::"status_foto" NOT NULL,
	"dibuat_pada" timestamp with time zone NOT NULL,
	"dihapus_pada" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "laporan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"foto_id" uuid NOT NULL,
	"pelapor_id" text NOT NULL,
	"alasan" "alasan_laporan" NOT NULL,
	"catatan" text,
	"status" "status_laporan" DEFAULT 'menunggu'::"status_laporan" NOT NULL,
	"dibuat_pada" timestamp with time zone NOT NULL,
	"ditinjau_pada" timestamp with time zone,
	CONSTRAINT "laporan_sekali_per_pelapor" UNIQUE("foto_id","pelapor_id")
);
--> statement-breakpoint
CREATE TABLE "sinkron_foto_arsip" (
	"tempat_id" uuid PRIMARY KEY,
	"referensi" text NOT NULL,
	"disinkron_pada" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "foto_jamaah_tempat_idx" ON "foto_jamaah" ("tempat_id","dibuat_pada");--> statement-breakpoint
CREATE INDEX "foto_jamaah_pengunggah_idx" ON "foto_jamaah" ("pengunggah_id","dibuat_pada");--> statement-breakpoint
CREATE INDEX "laporan_status_idx" ON "laporan" ("status","dibuat_pada");--> statement-breakpoint
ALTER TABLE "foto_arsip" ADD CONSTRAINT "foto_arsip_tempat_id_tempat_id_fkey" FOREIGN KEY ("tempat_id") REFERENCES "tempat"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "foto_jamaah" ADD CONSTRAINT "foto_jamaah_tempat_id_tempat_id_fkey" FOREIGN KEY ("tempat_id") REFERENCES "tempat"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "foto_jamaah" ADD CONSTRAINT "foto_jamaah_kajian_id_kajian_id_fkey" FOREIGN KEY ("kajian_id") REFERENCES "kajian"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "foto_jamaah" ADD CONSTRAINT "foto_jamaah_pengunggah_id_pengguna_id_fkey" FOREIGN KEY ("pengunggah_id") REFERENCES "pengguna"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "laporan" ADD CONSTRAINT "laporan_foto_id_foto_jamaah_id_fkey" FOREIGN KEY ("foto_id") REFERENCES "foto_jamaah"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "laporan" ADD CONSTRAINT "laporan_pelapor_id_pengguna_id_fkey" FOREIGN KEY ("pelapor_id") REFERENCES "pengguna"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sinkron_foto_arsip" ADD CONSTRAINT "sinkron_foto_arsip_tempat_id_tempat_id_fkey" FOREIGN KEY ("tempat_id") REFERENCES "tempat"("id") ON DELETE CASCADE;