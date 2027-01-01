export const LOCALES = ["en", "pl"] as const;
export type Locale = (typeof LOCALES)[number];

export const LANGUAGE_COOKIE = "ptp-language";
export const LANGUAGE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

/** The landing page has one static file for each language. */
export function landingPath(locale: Locale): "/" | "/pl/" {
  return locale === "pl" ? "/pl/" : "/";
}

interface LocaleSources {
  /** `user_metadata.language`. The user can write any value there, so it is not trusted. */
  account?: unknown;
  cookie?: string | null;
  acceptLanguage?: string | null;
}

function fromAcceptLanguage(header: string): Locale | null {
  let best: Locale | null = null;
  let bestQuality = 0;
  for (const entry of header.split(",")) {
    const [tag = "", ...parameters] = entry.split(";").map((part) => part.trim().toLowerCase());
    const language = tag.split("-")[0];
    const weight = parameters.find((parameter) => parameter.startsWith("q="));
    const quality = weight === undefined ? 1 : Number(weight.slice(2));
    // A quality of 0 or an unreadable one never wins. The first of two equal qualities stays.
    if (isLocale(language) && quality > bestQuality) {
      best = language;
      bestQuality = quality;
    }
  }
  return best;
}

export function resolveLocale({ account, cookie, acceptLanguage }: LocaleSources): Locale {
  if (isLocale(account)) return account;
  if (isLocale(cookie)) return cookie;
  return fromAcceptLanguage(acceptLanguage ?? "") ?? "en";
}
