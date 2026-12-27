// @ts-check
import { defineConfig, envField } from "astro/config";

import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import cloudflare from "@astrojs/cloudflare";

/** @type {import("astro").AstroIntegration} */
const pageCache = {
  name: "page-cache",
  hooks: {
    "astro:config:setup": ({ addMiddleware }) => {
      addMiddleware({ order: "pre", entrypoint: new URL("./src/lib/page-cache.ts", import.meta.url) });
    },
  },
};

// https://astro.build/config
export default defineConfig({
  output: "server",
  // The built-in prefetch only helps pages that the browser may cache. src/lib/link-prefetch.ts replaces it.
  prefetch: false,
  devToolbar: {
    enabled: false,
  },
  integrations: [react(), sitemap(), pageCache],
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      dedupe: ["react", "react-dom"],
    },
    optimizeDeps: {
      include: [
        "astro/virtual-modules/transitions.js",
        "astro/virtual-modules/transitions-router.js",
        "astro/virtual-modules/transitions-types.js",
        "astro/virtual-modules/transitions-events.js",
        "astro/virtual-modules/transitions-swap-functions.js",
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
    },
    ssr: {
      optimizeDeps: {
        include: [
          "@supabase/ssr",
          "astro/env/runtime",
          "react",
          "react-dom",
          "react-dom/server",
          "react/jsx-runtime",
          "react/jsx-dev-runtime",
        ],
      },
    },
  },
  adapter: cloudflare(),
  env: {
    schema: {
      SUPABASE_URL: envField.string({ context: "server", access: "secret", optional: true }),
      SUPABASE_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      AI_KEY_ENCRYPTION_KEY_V1: envField.string({ context: "server", access: "secret", optional: true }),
      OPENROUTER_MODEL: envField.string({ context: "server", access: "secret", optional: true }),
      OPENROUTER_REASONING_EFFORT: envField.string({ context: "server", access: "secret", optional: true }),
      AI_CONFIRMATION_SIGNING_SECRET: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
});
