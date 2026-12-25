import { configDefaults, defineConfig } from "vitest/config";

// Database, load and upgrade tests need a local Supabase: npm run test:database, npm run test:load,
// npm run rehearse:upgrade.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "tests/database/**", "tests/load/**", "tests/upgrade/**"],
  },
});
