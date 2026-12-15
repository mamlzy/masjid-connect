import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "poster",
    include: ["test/**/*.test.ts"],
  },
});
