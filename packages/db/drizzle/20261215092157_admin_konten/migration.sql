CREATE TYPE "status_foto_pemateri" AS ENUM('menunggu', 'disetujui', 'ditolak');--> statement-breakpoint
CREATE TABLE "foto_pemateri" (
	"id" uuid PRIMARY KEY,
	"pemateri_id" uuid NOT NULL,
	"pengunggah_id" text NOT NULL,
	"kunci" text NOT NULL UNIQUE,
	"lebar" integer NOT NULL,
	"tinggi" integer NOT NULL,
	"ukuran" integer NOT NULL,
	"status" "status_foto_pemateri" DEFAULT 'menunggu'::"status_foto_pemateri" NOT NULL,
	"dibuat_pada" timestamp with time zone NOT NULL,
	"diputuskan_pada" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "pengguna" ADD COLUMN "foto_dihapus_saat_dipulihkan" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "foto_pemateri_pemateri_idx" ON "foto_pemateri" ("pemateri_id","status");--> statement-breakpoint
CREATE INDEX "foto_pemateri_status_idx" ON "foto_pemateri" ("status","dibuat_pada");--> statement-breakpoint
CREATE UNIQUE INDEX "foto_pemateri_satu_menunggu" ON "foto_pemateri" ("pemateri_id","pengunggah_id") WHERE "status" = 'menunggu';--> statement-breakpoint
ALTER TABLE "foto_pemateri" ADD CONSTRAINT "foto_pemateri_pemateri_id_pemateri_id_fkey" FOREIGN KEY ("pemateri_id") REFERENCES "pemateri"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "foto_pemateri" ADD CONSTRAINT "foto_pemateri_pengunggah_id_pengguna_id_fkey" FOREIGN KEY ("pengunggah_id") REFERENCES "pengguna"("id") ON DELETE CASCADE;