import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const projectFile = (path: string) => new URL(`../../${path}`, import.meta.url);

function parseHeaderRules(source: string) {
  const rules: { pattern: string; headers: string[] }[] = [];
  for (const line of source.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (/^\s/u.test(line)) rules.at(-1)?.headers.push(line.trim());
    else rules.push({ pattern: line.trim(), headers: [] });
  }
  return rules;
}

void test("only the hashed Astro assets get a long-lived cache", () => {
  const rules = parseHeaderRules(readFileSync(projectFile("public/_headers"), "utf8"));
  const cacheRules = rules.filter(({ headers }) => headers.some((header) => /^(?:! )?cache-control/iu.test(header)));

  // Cloudflare joins the values when two rules set the same header, so exactly one rule may set it.
  assert.deepEqual(cacheRules, [
    { pattern: "/_astro/*", headers: ["Cache-Control: public, max-age=31536000, immutable"] },
  ]);
});

void test("nothing can put a file without a content hash in /_astro", () => {
  assert.equal(existsSync(projectFile("public/_astro")), false);

  const astroConfig = readFileSync(projectFile("astro.config.mjs"), "utf8");
  assert.doesNotMatch(astroConfig, /(?:entry|chunk|asset)FileNames/u);
});
