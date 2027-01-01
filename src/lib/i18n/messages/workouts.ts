import type { Locale } from "../locale.ts";
import { workouts as en, type WorkoutsMessages } from "./en/workouts.ts";
import { workouts as pl } from "./pl/workouts.ts";

export const workoutsMessages: Record<Locale, WorkoutsMessages> = { en, pl };
