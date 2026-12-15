ALTER TYPE "status_pemateri" ADD VALUE 'ditolak';--> statement-breakpoint
ALTER TABLE "pengguna" ADD COLUMN "ditahan_dipertahankan" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pengguna" ADD COLUMN "ditolak_saat_dipulihkan" integer DEFAULT 0 NOT NULL;