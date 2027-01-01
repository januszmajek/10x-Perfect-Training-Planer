import assert from "node:assert/strict";
import test from "node:test";
import { isLocale, LANGUAGE_COOKIE, LOCALES, landingPath, resolveLocale } from "./locale.ts";

void test("accepts only the two languages", () => {
  assert.deepEqual(LOCALES, ["en", "pl"]);
  assert.equal(LANGUAGE_COOKIE, "ptp-language");
  for (const value of LOCALES) assert.equal(isLocale(value), true);
  for (const value of ["PL", "de", "", "pl-PL", null, undefined, 1, ["pl"]]) assert.equal(isLocale(value), false);
});

void test("takes the account, then the cookie, then the browser, then English", () => {
  assert.equal(resolveLocale({ account: "en", cookie: "pl", acceptLanguage: "pl" }), "en");
  assert.equal(resolveLocale({ account: "de", cookie: "pl", acceptLanguage: "en" }), "pl");
  assert.equal(resolveLocale({ account: { language: "pl" }, cookie: "fr", acceptLanguage: "pl" }), "pl");
  assert.equal(resolveLocale({}), "en");
  assert.equal(resolveLocale({ account: null, cookie: null, acceptLanguage: null }), "en");
});

void test("selects the supported browser language with the highest quality", () => {
  const cases = [
    ["de, pl;q=0.8, en;q=0.5", "pl"],
    ["de", "en"],
    ["pl-PL", "pl"],
    ["PL-pl,en;q=0.9", "pl"],
    ["en;q=0.5, pl;q=0.9", "pl"],
    ["en, pl", "en"],
    ["pl;q=0, de", "en"],
    ["pl;q=0, en;q=0.1", "en"],
    ["pl;q=abc, en;q=0.2", "en"],
    ["*", "en"],
    ["", "en"],
  ] as const;
  for (const [acceptLanguage, expected] of cases) {
    assert.equal(resolveLocale({ acceptLanguage }), expected, acceptLanguage);
  }
});

void test("gives the landing page of each language", () => {
  assert.equal(landingPath("en"), "/");
  assert.equal(landingPath("pl"), "/pl/");
});
