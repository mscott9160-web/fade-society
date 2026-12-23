// Runs the database tests against a throwaway local Supabase (needs Docker, no hosted project).
// Starts one if needed and removes it afterwards. An already running one is left alone.
import { spawnSync } from "node:child_process";

const SUPABASE = "supabase@3.7.0";
const UNUSED =
  "studio,imgproxy,realtime,storage-api,logflare,vector,supavisor,postgres-meta,edge-runtime,mailpit";

const npx = (args, options = {}) =>
  spawnSync("npx", ["--yes", ...args], {
    shell: process.platform === "win32",
    encoding: "utf8",
    ...options,
  });
const status = () => npx([SUPABASE, "status", "-o", "env"]);

let current = status();
const alreadyRunning = current.status === 0;
let exitCode = 1;
try {
  if (!alreadyRunning) {
    console.log("Starting a local Supabase...");
    // Output is hidden on success because it includes the local keys.
    const started = npx([SUPABASE, "start", "-x", UNUSED]);
    if (started.status !== 0) throw new Error(`Supabase did not start.\n${started.stderr}`);
    current = status();
  }
  const values = Object.fromEntries(
    [...current.stdout.matchAll(/^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)="?([^"\r\n]*)"?/gm)].map(
      (match) => [match[1], match[2]],
    ),
  );
  if (!values.API_URL || !values.ANON_KEY || !values.SERVICE_ROLE_KEY)
    throw new Error("Could not read the local Supabase settings.");
  // --load runs the load tests instead (npm run test:load).
  const config = process.argv.includes("--load")
    ? "vitest.load.config.ts"
    : "vitest.database.config.ts";
  const tests = npx(["vitest", "run", "--config", config], {
    stdio: "inherit",
    env: {
      ...process.env,
      TEST_SUPABASE_URL: values.API_URL,
      TEST_SUPABASE_ANON_KEY: values.ANON_KEY,
      TEST_SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY,
    },
  });
  exitCode = tests.status ?? 1;
} catch (error) {
  console.error(error.message);
} finally {
  if (!alreadyRunning) npx([SUPABASE, "stop", "--no-backup"]);
}
process.exit(exitCode);
