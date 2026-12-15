CREATE TABLE "ikuti_pemateri" (
	"pengguna_id" text,
	"pemateri_id" uuid,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ikuti_pemateri_pkey" PRIMARY KEY("pengguna_id","pemateri_id")
);
--> statement-breakpoint
CREATE TABLE "ikuti_tempat" (
	"pengguna_id" text,
	"tempat_id" uuid,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ikuti_tempat_pkey" PRIMARY KEY("pengguna_id","tempat_id")
);
--> statement-breakpoint
CREATE TABLE "kehadiran" (
	"pengguna_id" text,
	"kajian_id" uuid,
	"tanggal" date,
	"dibuat_pada" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kehadiran_pkey" PRIMARY KEY("pengguna_id","kajian_id","tanggal")
);
--> statement-breakpoint
CREATE INDEX "ikuti_pemateri_pemateri_idx" ON "ikuti_pemateri" ("pemateri_id");--> statement-breakpoint
CREATE INDEX "ikuti_tempat_tempat_idx" ON "ikuti_tempat" ("tempat_id");--> statement-breakpoint
ALTER TABLE "ikuti_pemateri" ADD CONSTRAINT "ikuti_pemateri_pengguna_id_pengguna_id_fkey" FOREIGN KEY ("pengguna_id") REFERENCES "pengguna"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ikuti_pemateri" ADD CONSTRAINT "ikuti_pemateri_pemateri_id_pemateri_id_fkey" FOREIGN KEY ("pemateri_id") REFERENCES "pemateri"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ikuti_tempat" ADD CONSTRAINT "ikuti_tempat_pengguna_id_pengguna_id_fkey" FOREIGN KEY ("pengguna_id") REFERENCES "pengguna"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ikuti_tempat" ADD CONSTRAINT "ikuti_tempat_tempat_id_tempat_id_fkey" FOREIGN KEY ("tempat_id") REFERENCES "tempat"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "kehadiran" ADD CONSTRAINT "kehadiran_pengguna_id_pengguna_id_fkey" FOREIGN KEY ("pengguna_id") REFERENCES "pengguna"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "kehadiran" ADD CONSTRAINT "kehadiran_kajian_id_kajian_id_fkey" FOREIGN KEY ("kajian_id") REFERENCES "kajian"("id") ON DELETE CASCADE;