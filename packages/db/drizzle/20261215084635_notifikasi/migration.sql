CREATE TYPE "jenis_notifikasi" AS ENUM('perubahan', 'pengingat', 'terverifikasi', 'kajian_baru');--> statement-breakpoint
CREATE TYPE "status_notifikasi" AS ENUM('antre', 'terkirim', 'dilewati', 'gagal');--> statement-breakpoint
CREATE TABLE "langganan_push" (
	"endpoint" text PRIMARY KEY,
	"pengguna_id" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifikasi" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"pengguna_id" text NOT NULL,
	"jenis" "jenis_notifikasi" NOT NULL,
	"kunci" text NOT NULL,
	"judul" text NOT NULL,
	"isi" text NOT NULL,
	"url" text NOT NULL,
	"status" "status_notifikasi" DEFAULT 'antre'::"status_notifikasi" NOT NULL,
	"berlaku_sampai" timestamp with time zone,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	"diproses_pada" timestamp with time zone,
	CONSTRAINT "notifikasi_pengguna_kunci" UNIQUE("pengguna_id","kunci")
);
--> statement-breakpoint
ALTER TABLE "pengguna" ADD COLUMN "notifikasi_mati" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE INDEX "langganan_push_pengguna_idx" ON "langganan_push" ("pengguna_id");--> statement-breakpoint
CREATE INDEX "notifikasi_status_idx" ON "notifikasi" ("status");--> statement-breakpoint
CREATE INDEX "notifikasi_pengguna_diproses_idx" ON "notifikasi" ("pengguna_id","diproses_pada");--> statement-breakpoint
ALTER TABLE "langganan_push" ADD CONSTRAINT "langganan_push_pengguna_id_pengguna_id_fkey" FOREIGN KEY ("pengguna_id") REFERENCES "pengguna"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "notifikasi" ADD CONSTRAINT "notifikasi_pengguna_id_pengguna_id_fkey" FOREIGN KEY ("pengguna_id") REFERENCES "pengguna"("id") ON DELETE CASCADE;