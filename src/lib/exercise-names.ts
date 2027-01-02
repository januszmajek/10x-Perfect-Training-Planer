import type { Locale } from "./i18n/locale.ts";
import type { CatalogueExercise } from "./manual-workout-builder.ts";
import type { CurrentPlannedWorkout, CurrentPlannedWorkoutExercise } from "./planned-workouts.ts";
import type {
  CompletedWorkoutExercise,
  CompletedWorkoutHistoryEntry,
  WorkoutHistoryPage,
} from "./workout-history-client.ts";

/**
 * The loaders can run before the language is known, so `name` stays English and the Polish name of a preset travels
 * next to it. The pages and the API routes select the name with the functions in this file. `namePl` never goes to the
 * browser.
 */
export type WithPolishName<T> = T & { namePl?: string };

export type LoadedPlannedWorkout = Omit<CurrentPlannedWorkout, "exercises"> & {
  exercises: WithPolishName<CurrentPlannedWorkoutExercise>[];
};

export type LoadedHistoryEntry = Omit<CompletedWorkoutHistoryEntry, "exercises"> & {
  exercises: WithPolishName<CompletedWorkoutExercise>[];
};

export interface LoadedHistoryPage {
  entries: LoadedHistoryEntry[];
  nextCursor: string | null;
}

/** For a loader. A custom exercise has no Polish name, so it gets no field. */
export function polishName(value: unknown): { namePl?: string } {
  return typeof value === "string" ? { namePl: value } : {};
}

/** The order of a catalogue in one language. */
export function compareExerciseNames(locale: Locale) {
  return (left: { id: string; name: string }, right: { id: string; name: string }): number =>
    left.name.localeCompare(right.name, locale) || left.id.localeCompare(right.id);
}

function selectName<T extends { name: string; namePl?: string }>(
  { namePl, ...item }: T,
  locale: Locale,
): Omit<T, "namePl"> {
  return locale === "pl" && namePl !== undefined ? { ...item, name: namePl } : item;
}

/** English keeps the order of the database. Polish has its own order, and its presets keep the English name for search. */
export function localizeCatalogue<T extends CatalogueExercise>(
  catalogue: readonly WithPolishName<T>[],
  locale: Locale,
): T[] {
  const selected = catalogue.map((exercise) => {
    const item = selectName(exercise, locale) as unknown as T;
    return locale === "pl" && !item.isCustom ? { ...item, englishName: exercise.name } : item;
  });
  return locale === "pl" ? selected.sort(compareExerciseNames(locale)) : selected;
}

export function localizePlan(plan: LoadedPlannedWorkout, locale: Locale): CurrentPlannedWorkout {
  return { ...plan, exercises: plan.exercises.map((exercise) => selectName(exercise, locale)) };
}

export function localizeHistoryPage(page: LoadedHistoryPage, locale: Locale): WorkoutHistoryPage {
  return {
    ...page,
    entries: page.entries.map((entry) => ({
      ...entry,
      exercises: entry.exercises.map((exercise) => selectName(exercise, locale)),
    })),
  };
}
