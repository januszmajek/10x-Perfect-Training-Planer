import { spawnSync } from "node:child_process";
import { readLocalSupabaseStatus } from "./local-supabase-env.mjs";

// `supabase db reset --local` creates the database again and restarts the containers, which takes about 14 seconds.
// With `--db-url`, the CLI drops the objects in the running database instead, and then applies the same migrations and
// seed. That takes less than one second. The CLI uses this path only when the host is not the literal 127.0.0.1.
const { DB_URL } = readLocalSupabaseStatus("pnpm db:reset");
const url = new URL(DB_URL);
// This command deletes all data, so it must never reach a database on another machine.
if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
  process.stderr.write(`pnpm db:reset works only on local Supabase, not on ${url.hostname}.\n`);
  process.exit(1);
}
url.hostname = "localhost";
url.searchParams.set("sslmode", "disable");

const result = spawnSync("pnpm", ["exec", "supabase", "db", "reset", "--yes", "--db-url", url.href], {
  cwd: process.cwd(),
  stdio: "inherit",
});
process.exit(result.status ?? 1);
