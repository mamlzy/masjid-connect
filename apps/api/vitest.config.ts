import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "api-server",
    include: ["test/**/*.test.ts"],
    globalSetup: ["./test/support/global-setup.ts"],
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
