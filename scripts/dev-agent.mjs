import { spawn } from "node:child_process";
import { createLocalAppEnv } from "./local-supabase-env.mjs";

// Port 4321 belongs to `pnpm dev` and `pnpm test:e2e`, so browser checks by agents use their own port.
const PORT = "4322";

const { env } = createLocalAppEnv("pnpm dev:agent");
// Start Astro directly. A `pnpm exec` parent would stay in memory for as long as the server runs.
const server = spawn(
  process.execPath,
  ["node_modules/astro/bin/astro.mjs", "dev", "--host", "127.0.0.1", "--port", PORT],
  {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
  },
);

for (const signal of /** @type {const} */ (["SIGINT", "SIGTERM"])) {
  process.on(signal, () => {
    server.kill(signal);
  });
}
server.on("exit", (code) => {
  process.exit(code ?? 1);
});
