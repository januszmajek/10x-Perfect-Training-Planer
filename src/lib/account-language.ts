import type { SupabaseClient } from "@supabase/supabase-js";
import type { APIContext } from "astro";
import { isLocale, LANGUAGE_COOKIE, type Locale } from "./i18n/locale.ts";

const LANGUAGE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export function parseLanguageForm(entries: Iterable<[string, unknown]>): Locale | null {
  const values = [...entries];
  if (values.length !== 1 || values[0]?.[0] !== "language") return null;
  const language = values[0][1];
  return isLocale(language) ? language : null;
}

/** Saves the choice with the account. Supabase keeps the other metadata. */
export async function saveAccountLanguage(supabase: Pick<SupabaseClient, "auth">, language: Locale): Promise<boolean> {
  try {
    const { error } = await supabase.auth.updateUser({ data: { language } });
    return !error;
  } catch {
    return false;
  }
}

/** Remembers the language on this device, also for pages without a user. Scripts can read it. */
export function setLanguageCookie(
  cookies: Pick<APIContext["cookies"], "set">,
  language: Locale,
  secure: boolean,
): void {
  cookies.set(LANGUAGE_COOKIE, language, {
    httpOnly: false,
    maxAge: LANGUAGE_COOKIE_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure,
  });
}
