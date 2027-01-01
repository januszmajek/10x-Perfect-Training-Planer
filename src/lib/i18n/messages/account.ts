import type { Locale } from "../locale.ts";
import { account as en, type AccountMessages } from "./en/account.ts";
import { account as pl } from "./pl/account.ts";

export const accountMessages: Record<Locale, AccountMessages> = { en, pl };
