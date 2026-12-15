CREATE TYPE "status_usulan_edit" AS ENUM('usulan', 'terverifikasi', 'ditolak');--> statement-breakpoint
CREATE TABLE "usulan_edit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"kajian_id" uuid,
	"tempat_id" uuid,
	"nilai_baru" jsonb NOT NULL,
	"status" "status_usulan_edit" DEFAULT 'usulan'::"status_usulan_edit" NOT NULL,
	"pengusul_id" text,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usulan_edit_satu_target" CHECK (("kajian_id" IS NULL) <> ("tempat_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX "usulan_edit_kajian_idx" ON "usulan_edit" ("kajian_id");--> statement-breakpoint
CREATE INDEX "usulan_edit_tempat_idx" ON "usulan_edit" ("tempat_id");--> statement-breakpoint
ALTER TABLE "usulan_edit" ADD CONSTRAINT "usulan_edit_kajian_id_kajian_id_fkey" FOREIGN KEY ("kajian_id") REFERENCES "kajian"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "usulan_edit" ADD CONSTRAINT "usulan_edit_tempat_id_tempat_id_fkey" FOREIGN KEY ("tempat_id") REFERENCES "tempat"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "usulan_edit" ADD CONSTRAINT "usulan_edit_pengusul_id_pengguna_id_fkey" FOREIGN KEY ("pengusul_id") REFERENCES "pengguna"("id");