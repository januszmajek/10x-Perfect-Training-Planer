import type { AuthErrorCode } from "../../../auth-errors.ts";
import { selectPlural } from "../../format.ts";

const errors: Record<AuthErrorCode, string> = {
  invalid_credentials: "Invalid login credentials",
  account_exists: "User already registered",
  weak_password: "Password should be at least 6 characters.",
  invalid_input: "Check your email address and password and try again.",
  invalid_email: "Enter a valid email address",
  rate_limited: "Request rate limit reached",
  not_configured: "Supabase is not configured",
  signup_unavailable: "Account creation is temporarily unavailable. Please try again.",
  unknown: "Something went wrong. Please try again.",
};

export const auth = {
  emailLabel: "Email",
  emailPlaceholder: "you@example.com",
  passwordLabel: "Password",
  showPassword: "Show password",
  hidePassword: "Hide password",
  emailRequired: "Email is required",
  emailInvalid: "Enter a valid email address",
  passwordRequired: "Password is required",
  errors,
  signIn: {
    title: "Sign in",
    heading: "Sign in",
    passwordPlaceholder: "Your password",
    submit: "Sign in",
    submitting: "Signing in...",
    connectionLost: "The connection was lost. Check your network and try again.",
    noAccount: "Don't have an account?",
    signUpLink: "Sign up",
  },
  signUp: {
    title: "Sign up",
    heading: "Sign up",
    passwordPlaceholder: (min: number) => `Min. ${min} characters`,
    passwordTooShort: (min: number) => `Password must be at least ${min} characters`,
    moreCharactersNeeded: (count: number) =>
      selectPlural("en", count, {
        one: `${count} more character needed`,
        other: `${count} more characters needed`,
      }),
    confirmPasswordLabel: "Confirm password",
    confirmPasswordPlaceholder: "Re-enter your password",
    confirmPasswordRequired: "Please confirm your password",
    passwordMismatch: "Passwords do not match",
    submit: "Create account",
    submitting: "Creating account...",
    connectionLost:
      "The connection was lost. Check your network and try again. If your account already exists, sign in.",
    haveAccount: "Already have an account?",
    signInLink: "Sign in",
  },
};

export type AuthMessages = typeof auth;
