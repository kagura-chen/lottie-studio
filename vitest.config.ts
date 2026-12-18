import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Worker threads avoid spawning child processes, which some restricted
    // Windows sandboxes deny.
    pool: "threads",
    include: ["tests/**/*.test.ts"],
  },
});
