import type { Locale } from "../locale.ts";
import { landing as en, type LandingMessages } from "./en/landing.ts";
import { landing as pl } from "./pl/landing.ts";

export const landingMessages: Record<Locale, LandingMessages> = { en, pl };
