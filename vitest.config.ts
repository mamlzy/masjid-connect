import { defineConfig } from "vitest/config";

// For running every test project from the root (e.g. `pnpm test:watch`, editor
// integrations). `pnpm test` runs each package's own `vitest run` through Turborepo.
export default defineConfig({
  test: {
    projects: ["packages/*/vitest.config.ts", "apps/*/vitest.config.ts"],
  },
});
