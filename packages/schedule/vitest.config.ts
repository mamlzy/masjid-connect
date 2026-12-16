import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "schedule",
    include: ["test/**/*.test.ts"],
  },
});
