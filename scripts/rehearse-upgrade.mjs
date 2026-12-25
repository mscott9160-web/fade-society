// Rehearses the online update on this computer (needs Docker). See docs/update-day.md.
//
// 1. Starts a throwaway local Supabase with only the updates the online database has
//    (default: through 0020; pass --from 0025 to start elsewhere).
// 2. Fills it with realistic data (tests/upgrade/before.test.ts).
// 3. Applies the remaining updates one by one, as `supabase db push` does online.
// 4. Checks the data survived and the current app works with it (tests/upgrade/after.test.ts).
// 5. Runs the full database tests on the updated database.
// It removes everything afterwards. It refuses to run while another local Supabase for this
// project is running, so it never touches your other local data.
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const SUPABASE = "supabase@3.7.0";
const UNUSED =
  "studio,imgproxy,realtime,logflare,vector,supavisor,postgres-meta,edge-runtime,mailpit";
const fromArg = process.argv.indexOf("--from");
const FROM = fromArg > 0 ? process.argv[fromArg + 1] : "0020";

const run = (command, args, options = {}) =>
  spawnSync(command, args, { shell: process.platform === "win32", encoding: "utf8", ...options });
const supabase = (args, options) => run("npx", ["--yes", SUPABASE, ...args], options);

const migrations = readdirSync("supabase/migrations")
  .filter((name) => name.endsWith(".sql"))
  .sort();
const version = (name) => name.split("_")[0];
const before = migrations.filter((name) => version(name) <= FROM);
const after = migrations.filter((name) => version(name) > FROM);
if (!before.length || version(before.at(-1)) !== FROM) {
  console.error(`There is no update ${FROM} in supabase/migrations.`);
  process.exit(1);
}

if (supabase(["status"]).status === 0) {
  console.error("A local Supabase for this project is running. Stop it first: npx supabase stop");
  process.exit(1);
}

const workdir = mkdtempSync(join(tmpdir(), "fade-upgrade-"));
const stateFile = join(workdir, "state.json");
let exitCode = 1;
let started = false;
const step = (text) => console.log(`\n== ${text}`);

try {
  mkdirSync(join(workdir, "supabase", "migrations"), { recursive: true });
  // The seed is off: it is written for the latest schema, and the rehearsal brings its own data.
  writeFileSync(
    join(workdir, "supabase", "config.toml"),
    readFileSync("supabase/config.toml", "utf8").replace(
      /(\[db\.seed\]\s*\nenabled = )true/,
      "$1false",
    ),
  );
  cpSync("supabase/templates", join(workdir, "supabase", "templates"), { recursive: true });
  for (const name of before)
    cpSync(join("supabase/migrations", name), join(workdir, "supabase", "migrations", name));

  step(`Starting a local database with updates ${version(before[0])}–${FROM}`);
  // Output is hidden on success because it includes the local keys.
  const start = supabase(["start", "--workdir", workdir, "-x", UNUSED]);
  started = true;
  if (start.status !== 0) throw new Error(`Supabase did not start.\n${start.stderr}`);

  const status = supabase(["status", "--workdir", workdir, "-o", "env"]);
  const values = Object.fromEntries(
    [...status.stdout.matchAll(/^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)="?([^"\r\n]*)"?/gm)].map(
      (match) => [match[1], match[2]],
    ),
  );
  if (!values.API_URL || !values.ANON_KEY || !values.SERVICE_ROLE_KEY)
    throw new Error("Could not read the local Supabase settings.");
  const env = {
    ...process.env,
    TEST_SUPABASE_URL: values.API_URL,
    TEST_SUPABASE_ANON_KEY: values.ANON_KEY,
    TEST_SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY,
    UPGRADE_STATE_FILE: stateFile,
    VITE_CONFIG_NATIVE_IGNORE_WARNING: "true",
  };
  const vitest = (config, file) => {
    const args = ["--yes", "vitest", "run", "--config", config, ...(file ? [file] : [])];
    if (run("npx", args, { stdio: "inherit", env }).status !== 0)
      throw new Error(`Failed: ${file ?? config}`);
  };

  step("Filling it with realistic data");
  vitest("vitest.upgrade.config.ts", "tests/upgrade/before.test.ts");

  step(`Applying updates ${version(after[0])}–${version(after.at(-1))}`);
  for (const name of after)
    cpSync(join("supabase/migrations", name), join(workdir, "supabase", "migrations", name));
  const up = supabase(["migration", "up", "--workdir", workdir], { stdio: "inherit" });
  if (up.status !== 0) throw new Error("An update failed. The message above names it.");

  step("Checking the data survived and the app works with it");
  vitest("vitest.upgrade.config.ts", "tests/upgrade/after.test.ts");

  step("Running the full database tests on the updated database");
  vitest("vitest.database.config.ts");

  console.log(`\nRehearsal passed: ${after.length} updates applied on top of update ${FROM}.`);
  exitCode = 0;
} catch (error) {
  console.error(`\nRehearsal failed. ${error.message}`);
} finally {
  if (started) supabase(["stop", "--workdir", workdir, "--no-backup"]);
  rmSync(workdir, { recursive: true, force: true });
}
process.exit(exitCode);
