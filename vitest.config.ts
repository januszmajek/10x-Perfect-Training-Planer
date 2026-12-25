import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "astro:transitions/client": "astro/virtual-modules/transitions-router.js",
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    environmentOptions: {
      jsdom: {
        pretendToBeVisual: true,
      },
    },
    include: ["src/**/*.test.tsx"],
    setupFiles: ["./src/test/ui/setup.ts"],
  },
});
