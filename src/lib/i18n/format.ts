import type { Locale } from "./locale.ts";

const INTL_LOCALES: Record<Locale, string> = { en: "en-US", pl: "pl-PL" };

export interface PluralForms {
  en: { one: string; other: string };
  pl: { one: string; few: string; many: string };
}

/** Returns the form that `count` needs in this language. Each form is a full text. */
export function selectPlural<L extends Locale>(locale: L, count: number, forms: PluralForms[L]): string {
  const category = new Intl.PluralRules(INTL_LOCALES[locale]).select(count);
  const table = forms as Partial<Record<Intl.LDMLPluralRule, string>>;
  // Polish gives "other" only for fractions, which read like "many" here.
  return table[category] ?? table.other ?? table.many ?? "";
}

/** For many dates with the same fields: creating a formatter is slow. */
export function dateFormatter(locale: Locale, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(INTL_LOCALES[locale], options);
}

export function formatDate(locale: Locale, date: Date, options: Intl.DateTimeFormatOptions): string {
  return dateFormatter(locale, options).format(date);
}

export function formatNumber(locale: Locale, value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(INTL_LOCALES[locale], options).format(value);
}
