import assert from "node:assert/strict";
import test from "node:test";
import { AUTH_ERROR_CODES, parseAuthErrorCode, toAuthErrorCode } from "./auth-errors.ts";
import { authMessages } from "./i18n/messages/auth.ts";
import { LOCALES } from "./i18n/locale.ts";

void test("maps the known Supabase codes to our codes", () => {
  const cases = [
    ["invalid_credentials", "invalid_credentials"],
    ["user_already_exists", "account_exists"],
    ["email_exists", "account_exists"],
    ["weak_password", "weak_password"],
    ["validation_failed", "invalid_input"],
    ["email_address_invalid", "invalid_email"],
    ["over_request_rate_limit", "rate_limited"],
  ] as const;
  for (const [code, expected] of cases) assert.equal(toAuthErrorCode({ code }), expected, code);
});

void test("maps every other error to unknown", () => {
  for (const error of [{}, { code: "" }, { code: "unexpected_failure" }, { code: "toString" }]) {
    assert.equal(toAuthErrorCode(error), "unknown");
  }
});

void test("accepts only our codes from the URL", () => {
  assert.equal(parseAuthErrorCode(null), null);
  for (const code of AUTH_ERROR_CODES) assert.equal(parseAuthErrorCode(code), code);
  for (const value of ["", "Call this number", "toString"]) assert.equal(parseAuthErrorCode(value), "unknown");
});

void test("has a message for every code in both languages", () => {
  for (const locale of LOCALES) {
    assert.deepEqual(Object.keys(authMessages[locale].errors).sort(), [...AUTH_ERROR_CODES].sort(), locale);
  }
});
