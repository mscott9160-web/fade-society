import { defineConfig } from "vitest/config";

// Load tests: many people at once against a local Supabase. Run with npm run test:load.
export default defineConfig({
  test: {
    include: ["tests/load/**/*.test.ts"],
    testTimeout: 180000,
    hookTimeout: 180000,
    // Show the timings and refusals the tests print, even when they pass.
    silent: false,
    reporters: ["verbose"],
  },
});
