CREATE TYPE "jenis_target_konfirmasi" AS ENUM('kajian', 'tempat', 'pemateri', 'perubahan', 'usulan_edit');--> statement-breakpoint
CREATE TYPE "nilai_konfirmasi" AS ENUM('benar', 'tidak_sesuai');--> statement-breakpoint
CREATE TABLE "konfirmasi" (
	"jenis" "jenis_target_konfirmasi",
	"target_id" uuid,
	"pengguna_id" text,
	"nilai" "nilai_konfirmasi" NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diubah_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "konfirmasi_pkey" PRIMARY KEY("jenis","target_id","pengguna_id")
);
--> statement-breakpoint
CREATE TABLE "pengaturan" (
	"id" boolean PRIMARY KEY DEFAULT true,
	"ambang_konfirmasi" integer DEFAULT 3 NOT NULL,
	"ambang_skor" integer DEFAULT 3 NOT NULL,
	"diubah_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pengaturan_satu_baris" CHECK ("id"),
	CONSTRAINT "pengaturan_ambang_positif" CHECK ("ambang_konfirmasi" >= 1 AND "ambang_skor" >= 1)
);
--> statement-breakpoint
CREATE INDEX "konfirmasi_pengguna_idx" ON "konfirmasi" ("pengguna_id");--> statement-breakpoint
ALTER TABLE "konfirmasi" ADD CONSTRAINT "konfirmasi_pengguna_id_pengguna_id_fkey" FOREIGN KEY ("pengguna_id") REFERENCES "pengguna"("id") ON DELETE CASCADE;