import { configDefaults, defineConfig } from "vitest/config";

// Database tests need a running local Supabase: npm run test:database.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, "tests/database/**"] },
});
