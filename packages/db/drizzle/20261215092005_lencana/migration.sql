CREATE TYPE "jenis_lencana" AS ENUM('langkah_pertama', 'penunjuk_jalan', 'mata_jamaah', 'pencatat_majelis', 'juru_foto', 'penjaga_kabar');--> statement-breakpoint
CREATE TABLE "lencana" (
	"pengguna_id" text,
	"jenis" "jenis_lencana",
	"diraih_pada" timestamp with time zone NOT NULL,
	CONSTRAINT "lencana_pkey" PRIMARY KEY("pengguna_id","jenis")
);
--> statement-breakpoint
ALTER TABLE "lencana" ADD CONSTRAINT "lencana_pengguna_id_pengguna_id_fkey" FOREIGN KEY ("pengguna_id") REFERENCES "pengguna"("id") ON DELETE CASCADE;