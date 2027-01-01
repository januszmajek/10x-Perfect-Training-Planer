import { createContext, useContext, type ReactNode } from "react";
import type { Locale } from "@/lib/i18n/locale";

// English is the default, so a test of one component needs no provider.
const LocaleContext = createContext<Locale>("en");

/** Every island renders this with its `locale` prop, so the server and the browser use the same language. */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}
