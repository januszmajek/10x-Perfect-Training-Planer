import type { Locale } from "../locale.ts";
import { board as en, type BoardMessages } from "./en/board.ts";
import { board as pl } from "./pl/board.ts";

export const boardMessages: Record<Locale, BoardMessages> = { en, pl };
