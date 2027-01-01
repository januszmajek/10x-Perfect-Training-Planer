import type { Locale } from "../locale.ts";
import { auth as en, type AuthMessages } from "./en/auth.ts";
import { auth as pl } from "./pl/auth.ts";

export const authMessages: Record<Locale, AuthMessages> = { en, pl };
