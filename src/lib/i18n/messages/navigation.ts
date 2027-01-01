import type { Locale } from "../locale.ts";
import { navigation as en, type NavigationMessages } from "./en/navigation.ts";
import { navigation as pl } from "./pl/navigation.ts";

export const navigationMessages: Record<Locale, NavigationMessages> = { en, pl };
