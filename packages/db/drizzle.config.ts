import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  // `generate` never connects; this only matters for push/pull/studio.
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://mc:mc@localhost:54329/postgres" },
  extensionsFilters: ["postgis"],
});
