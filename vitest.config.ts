import { configDefaults, defineConfig } from "vitest/config";

// Database and load tests need a running local Supabase: npm run test:database, npm run test:load.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, "tests/database/**", "tests/load/**"] },
});
