import assert from "node:assert/strict";
import test from "node:test";
import { parseLanguageForm, saveAccountLanguage, setLanguageCookie } from "./account-language.ts";

void test("accepts one supported language and nothing else", () => {
  assert.equal(parseLanguageForm([["language", "pl"]]), "pl");
  assert.equal(parseLanguageForm([["language", "en"]]), "en");
  const invalid: [string, unknown][][] = [
    [],
    [["language", "de"]],
    [["lang", "pl"]],
    [
      ["language", "pl"],
      ["role", "admin"],
    ],
  ];
  for (const entries of invalid) assert.equal(parseLanguageForm(entries), null);
});

void test("writes only the language to the account and reports a failure", async () => {
  const updates: unknown[] = [];
  const client = (updateUser: (attributes: unknown) => Promise<{ error: Error | null }>) =>
    ({ auth: { updateUser } }) as unknown as Parameters<typeof saveAccountLanguage>[0];

  const saved = await saveAccountLanguage(
    client((attributes) => {
      updates.push(attributes);
      return Promise.resolve({ error: null });
    }),
    "pl",
  );
  assert.equal(saved, true);
  assert.deepEqual(updates, [{ data: { language: "pl" } }]);
  const rejected = client(() => Promise.resolve({ error: new Error("rejected") }));
  assert.equal(await saveAccountLanguage(rejected, "pl"), false);
  const dropped = client(() => Promise.reject(new Error("connection lost")));
  assert.equal(await saveAccountLanguage(dropped, "pl"), false);
});

void test("keeps the language cookie for a year and readable by scripts", () => {
  const written: unknown[] = [];
  setLanguageCookie({ set: (...values: unknown[]) => written.push(values) }, "pl", true);
  assert.deepEqual(written, [
    ["ptp-language", "pl", { httpOnly: false, maxAge: 31_536_000, path: "/", sameSite: "lax", secure: true }],
  ]);
});
