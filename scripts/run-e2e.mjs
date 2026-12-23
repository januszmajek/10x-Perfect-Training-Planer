import { spawnSync } from "node:child_process";
import { createLocalAppEnv } from "./local-supabase-env.mjs";

function createE2eEnv() {
  const { env, local } = createLocalAppEnv("pnpm test:e2e");
  return {
    ...env,
    PLAYWRIGHT_TEST: "1",
    SUPABASE_SERVICE_ROLE_KEY: Object.hasOwn(local, "SECRET_KEY") ? local.SECRET_KEY : local.SERVICE_ROLE_KEY,
    SUPABASE_DB_URL: local.DB_URL,
  };
}

const args = process.argv.slice(2).filter((argument) => argument !== "--");
const env = args.includes("--list") ? process.env : createE2eEnv();

const result = spawnSync("pnpm", ["exec", "playwright", "test", ...args], {
  cwd: process.cwd(),
  env,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
