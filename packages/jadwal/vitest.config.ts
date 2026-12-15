import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "jadwal",
    include: ["test/**/*.test.ts"],
  },
});
