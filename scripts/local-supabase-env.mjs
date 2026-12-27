import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

/** @param {string} command */
export function readLocalSupabaseStatus(command) {
  const result = spawnSync("pnpm", ["exec", "supabase", "status", "-o", "env"], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  if (result.status !== 0) fail(`Local Supabase must be running before ${command}.`);

  /** @type {Record<string, string>} */
  const values = {};
  for (const line of result.stdout.split("\n")) {
    const match = /^([A-Z_]+)=(?:"([^"]*)"|(.*))$/u.exec(line);
    if (match) values[match[1]] = match[2] || match[3] || "";
  }
  if (!values.API_URL || !values.ANON_KEY || !(values.SECRET_KEY || values.SERVICE_ROLE_KEY)) {
    fail("Local Supabase status did not provide API_URL, ANON_KEY, and an admin key.");
  }
  return values;
}

/** @param {string | undefined} value */
function normalizeLoopbackUrl(value) {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.hostname === "localhost" ? `127.0.0.1:${url.port}` : url.host;
}

/**
 * The Cloudflare dev runtime prefers `.dev.vars` over the process environment. Stop when that file would send
 * test accounts and test data to a Supabase project that is not the local one.
 *
 * @param {string} command
 * @param {string} localApiUrl
 */
function assertDevVarsUseLocalSupabase(command, localApiUrl) {
  if (!existsSync(".dev.vars")) return;
  const devVars = parseEnv(readFileSync(".dev.vars", "utf8"));
  if (normalizeLoopbackUrl(devVars.SUPABASE_URL) !== normalizeLoopbackUrl(localApiUrl)) {
    fail(`SUPABASE_URL in .dev.vars must be the local Supabase URL (${localApiUrl}) before ${command}.`);
  }
}

/**
 * Builds an app environment for local Supabase with throwaway secrets. Values in `.dev.vars` still win if it exists.
 *
 * @param {string} command The user-facing command name for error messages.
 */
export function createLocalAppEnv(command) {
  const local = readLocalSupabaseStatus(command);
  assertDevVarsUseLocalSupabase(command, local.API_URL);
  return {
    env: {
      ...process.env,
      SUPABASE_URL: local.API_URL,
      SUPABASE_KEY: local.ANON_KEY,
      OPENROUTER_MODEL: "e2e-test-model",
      AI_CONFIRMATION_SIGNING_SECRET: randomBytes(32).toString("hex"),
      AI_KEY_ENCRYPTION_KEY_V1: randomBytes(32).toString("base64url"),
    },
    local,
  };
}
