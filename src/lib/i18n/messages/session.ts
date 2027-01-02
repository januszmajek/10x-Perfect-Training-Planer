import type { Locale } from "../locale.ts";
import { session as en, type SessionMessages } from "./en/session.ts";
import { session as pl } from "./pl/session.ts";

export const sessionMessages: Record<Locale, SessionMessages> = { en, pl };
