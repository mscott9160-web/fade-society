import { defineConfig } from "vitest/config";

// The upgrade rehearsal: npm run rehearse:upgrade (scripts/rehearse-upgrade.mjs runs each step).
export default defineConfig({
  test: {
    include: ["tests/upgrade/**/*.test.ts"],
    testTimeout: 60000,
    hookTimeout: 60000,
  },
});
