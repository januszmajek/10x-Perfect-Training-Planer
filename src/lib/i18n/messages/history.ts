import type { Locale } from "../locale.ts";
import { history as en, type HistoryMessages } from "./en/history.ts";
import { history as pl } from "./pl/history.ts";

export const historyMessages: Record<Locale, HistoryMessages> = { en, pl };
