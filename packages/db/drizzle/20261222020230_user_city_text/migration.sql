ALTER TABLE "users" ALTER COLUMN "city" SET DATA TYPE text USING "city"::text;--> statement-breakpoint
DROP TYPE "user_city";