/** The values that `?error=` on the sign-in and sign-up pages can have. */
export const AUTH_ERROR_CODES = [
  "invalid_credentials",
  "account_exists",
  "weak_password",
  "invalid_input",
  "invalid_email",
  "rate_limited",
  "not_configured",
  "signup_unavailable",
  "unknown",
] as const;
export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

const SUPABASE_CODES = new Map<string, AuthErrorCode>([
  ["invalid_credentials", "invalid_credentials"],
  ["user_already_exists", "account_exists"],
  ["email_exists", "account_exists"],
  ["weak_password", "weak_password"],
  ["validation_failed", "invalid_input"],
  ["email_address_invalid", "invalid_email"],
  ["over_request_rate_limit", "rate_limited"],
]);

export function toAuthErrorCode(error: { code?: string }): AuthErrorCode {
  return SUPABASE_CODES.get(error.code ?? "") ?? "unknown";
}

/** Anyone can write the URL, so a value outside the list gives the general message. */
export function parseAuthErrorCode(value: string | null): AuthErrorCode | null {
  if (value === null) return null;
  return AUTH_ERROR_CODES.find((code) => code === value) ?? "unknown";
}
