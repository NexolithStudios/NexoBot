import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["src/**/*.test.ts"] } },
      {
        test: {
          name: "database",
          include: ["test/**/*.test.ts"],
          globalSetup: ["test/support/setUpDatabase.ts"],
          // The tests share one database, so they take turns.
          fileParallelism: false,
        },
      },
    ],
  },
});
