import type { Locale } from "../locale.ts";
import { common as en, type CommonMessages } from "./en/common.ts";
import { common as pl } from "./pl/common.ts";

export const commonMessages: Record<Locale, CommonMessages> = { en, pl };
