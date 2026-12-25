import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, rmSync } from "node:fs";

const CACHE = "node_modules/.cache/eslint-fast.json";
const CLEAN_CACHE = `${CACHE}.clean`;

// ESLint also caches errors. A type error in one file can disappear after a change to a different file, but the cache
// still reports it. For this reason, each run starts from the cache of the last run without errors.
if (existsSync(CLEAN_CACHE)) copyFileSync(CLEAN_CACHE, CACHE);
else rmSync(CACHE, { force: true });

const result = spawnSync(
  process.execPath,
  [
    "node_modules/eslint/bin/eslint.js",
    ".",
    "--cache",
    "--cache-strategy",
    "content",
    "--cache-location",
    CACHE,
    ...process.argv.slice(2),
  ],
  { stdio: "inherit" },
);
if (result.status === 0) copyFileSync(CACHE, CLEAN_CACHE);
process.exit(result.status ?? 1);
