import type { Locale } from "../locale.ts";
import { plan as en, type PlanMessages } from "./en/plan.ts";
import { plan as pl } from "./pl/plan.ts";

export const planMessages: Record<Locale, PlanMessages> = { en, pl };
