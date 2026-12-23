import { spawn } from "node:child_process";
import { createLocalAppEnv } from "./local-supabase-env.mjs";

// Port 4321 belongs to `pnpm dev` and `pnpm test:e2e`, so browser checks by agents use their own port.
const PORT = "4322";

const { env } = createLocalAppEnv("pnpm dev:agent");
const server = spawn("pnpm", ["exec", "astro", "dev", "--host", "127.0.0.1", "--port", PORT], {
  cwd: process.cwd(),
  env,
  stdio: "inherit",
});

for (const signal of /** @type {const} */ (["SIGINT", "SIGTERM"])) {
  process.on(signal, () => {
    server.kill(signal);
  });
}
server.on("exit", (code) => {
  process.exit(code ?? 1);
});
