CREATE TYPE "fasilitas_tempat" AS ENUM('parkir_motor', 'parkir_mobil', 'area_akhwat', 'ac', 'tempat_wudhu');--> statement-breakpoint
CREATE TYPE "audiens_kajian" AS ENUM('umum', 'muslimah', 'ikhwan');--> statement-breakpoint
CREATE TYPE "gender_pemateri" AS ENUM('pria', 'wanita');--> statement-breakpoint
CREATE TYPE "jenis_kajian" AS ENUM('rutin', 'sekali');--> statement-breakpoint
CREATE TYPE "jenis_perubahan" AS ENUM('libur', 'ganti_pemateri', 'ganti_jam');--> statement-breakpoint
CREATE TYPE "status_kajian" AS ENUM('usulan', 'terverifikasi', 'ditolak', 'berhenti');--> statement-breakpoint
CREATE TYPE "status_pemateri" AS ENUM('usulan', 'terverifikasi');--> statement-breakpoint
CREATE TYPE "status_perubahan" AS ENUM('usulan', 'terverifikasi', 'ditolak');--> statement-breakpoint
CREATE TABLE "kajian" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"tempat_id" uuid NOT NULL,
	"jenis" "jenis_kajian" NOT NULL,
	"pola" jsonb NOT NULL,
	"waktu" jsonb NOT NULL,
	"judul" text NOT NULL,
	"tema" text,
	"audiens" "audiens_kajian" DEFAULT 'umum'::"audiens_kajian" NOT NULL,
	"link_live" text,
	"catatan" text,
	"status" "status_kajian" DEFAULT 'usulan'::"status_kajian" NOT NULL,
	"pengusul_id" text,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kajian_jenis_sesuai_pola" CHECK (("jenis" = 'sekali') = ("pola"->>'jenis' = 'sekali'))
);
--> statement-breakpoint
CREATE TABLE "kajian_pemateri" (
	"kajian_id" uuid,
	"pemateri_id" uuid,
	"urutan" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "kajian_pemateri_pkey" PRIMARY KEY("kajian_id","pemateri_id")
);
--> statement-breakpoint
CREATE TABLE "pemateri" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"nama" text NOT NULL,
	"gelar" text,
	"gender" "gender_pemateri" NOT NULL,
	"alias" text[] DEFAULT '{}'::text[] NOT NULL,
	"link" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" "status_pemateri" DEFAULT 'usulan'::"status_pemateri" NOT NULL,
	"pengusul_id" text,
	"digabung_ke" uuid,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "perubahan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"kajian_id" uuid NOT NULL,
	"tanggal" date NOT NULL,
	"jenis" "jenis_perubahan" NOT NULL,
	"pemateri" uuid[],
	"jam" text,
	"status" "status_perubahan" DEFAULT 'usulan'::"status_perubahan" NOT NULL,
	"pengusul_id" text,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "perubahan_nilai_sesuai_jenis" CHECK (("jenis" = 'ganti_pemateri') = ("pemateri" IS NOT NULL)
        AND ("jenis" = 'ganti_jam') = ("jam" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "tempat" ADD COLUMN "fasilitas" "fasilitas_tempat"[] DEFAULT '{}'::"fasilitas_tempat"[] NOT NULL;--> statement-breakpoint
CREATE INDEX "kajian_tempat_idx" ON "kajian" ("tempat_id");--> statement-breakpoint
CREATE INDEX "kajian_pemateri_pemateri_idx" ON "kajian_pemateri" ("pemateri_id");--> statement-breakpoint
CREATE INDEX "pemateri_nama_trgm" ON "pemateri" USING gin ("nama" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "perubahan_kajian_tanggal_idx" ON "perubahan" ("kajian_id","tanggal");--> statement-breakpoint
ALTER TABLE "kajian" ADD CONSTRAINT "kajian_tempat_id_tempat_id_fkey" FOREIGN KEY ("tempat_id") REFERENCES "tempat"("id");--> statement-breakpoint
ALTER TABLE "kajian" ADD CONSTRAINT "kajian_pengusul_id_pengguna_id_fkey" FOREIGN KEY ("pengusul_id") REFERENCES "pengguna"("id");--> statement-breakpoint
ALTER TABLE "kajian_pemateri" ADD CONSTRAINT "kajian_pemateri_kajian_id_kajian_id_fkey" FOREIGN KEY ("kajian_id") REFERENCES "kajian"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "kajian_pemateri" ADD CONSTRAINT "kajian_pemateri_pemateri_id_pemateri_id_fkey" FOREIGN KEY ("pemateri_id") REFERENCES "pemateri"("id");--> statement-breakpoint
ALTER TABLE "pemateri" ADD CONSTRAINT "pemateri_pengusul_id_pengguna_id_fkey" FOREIGN KEY ("pengusul_id") REFERENCES "pengguna"("id");--> statement-breakpoint
ALTER TABLE "pemateri" ADD CONSTRAINT "pemateri_digabung_ke_pemateri_id_fkey" FOREIGN KEY ("digabung_ke") REFERENCES "pemateri"("id");--> statement-breakpoint
ALTER TABLE "perubahan" ADD CONSTRAINT "perubahan_kajian_id_kajian_id_fkey" FOREIGN KEY ("kajian_id") REFERENCES "kajian"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "perubahan" ADD CONSTRAINT "perubahan_pengusul_id_pengguna_id_fkey" FOREIGN KEY ("pengusul_id") REFERENCES "pengguna"("id");