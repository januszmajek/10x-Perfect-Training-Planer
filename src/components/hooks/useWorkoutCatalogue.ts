import { useState } from "react";
import type { CustomExerciseUpdate } from "@/lib/custom-exercises";
import { compareExerciseNames } from "@/lib/exercise-names";
import type { Locale } from "@/lib/i18n/locale";
import type { CatalogueExercise } from "@/lib/manual-workout-builder";
import type { RecoveryAwareCatalogueExercise, RecoveryMuscleContext } from "@/lib/recovery-aware-catalogue";

function isRecoveryAware(exercise: CatalogueExercise): exercise is RecoveryAwareCatalogueExercise {
  return "recovery" in exercise;
}

/** The catalogue already contains every recovering muscle, so a new exercise needs no request for its state. */
function withRecovery<T extends CatalogueExercise>(catalogue: readonly T[], exercise: CatalogueExercise): T {
  const all: readonly CatalogueExercise[] = catalogue;
  const recoveryCatalogue = all.filter(isRecoveryAware);
  if (recoveryCatalogue.length === 0) return exercise as T;

  const recovering = new Map<string, RecoveryMuscleContext>(
    recoveryCatalogue.flatMap(({ recovery }) => recovery.recoveringMuscles.map((muscle) => [muscle.code, muscle])),
  );
  const recoveringMuscles = exercise.muscles.flatMap(({ code, role }) => {
    const context = role === "primary" ? recovering.get(code) : undefined;
    return context ? [context] : [];
  });

  return { ...exercise, recovery: { state: recoveringMuscles.length ? "recovering" : "ready", recoveringMuscles } };
}

function addToCatalogue<T extends CatalogueExercise>(
  catalogue: readonly T[],
  exercise: CatalogueExercise,
  locale: Locale,
): T[] {
  // A retry can return an exercise that is already in the list.
  const others = catalogue.filter(({ id }) => id !== exercise.id);
  const compare = compareExerciseNames(locale);
  const next = others.findIndex((other) => compare(other, exercise) > 0);
  others.splice(next === -1 ? others.length : next, 0, withRecovery(others, exercise));
  return others;
}

function updateInCatalogue<T extends CatalogueExercise>(
  catalogue: readonly T[],
  { exercise, recoveringMuscles }: CustomExerciseUpdate,
  locale: Locale,
): T[] {
  // Without the recovery list, only the edited card can change.
  if (recoveringMuscles === null) return addToCatalogue(catalogue, exercise, locale);

  const recovering = new Map(recoveringMuscles.map((muscle) => [muscle.code, muscle]));
  const next = addToCatalogue(catalogue, exercise, locale);
  if (!catalogue.some(isRecoveryAware)) return next;

  return next.map((item) => {
    const muscles = item.muscles.flatMap(({ code, role }) => {
      const context = role === "primary" ? recovering.get(code) : undefined;
      return context ? [context] : [];
    });
    return { ...item, recovery: { state: muscles.length ? "recovering" : "ready", recoveringMuscles: muscles } };
  });
}

/** The server catalogue with the changes that the user makes to custom exercises on this page. */
export function useWorkoutCatalogue<T extends CatalogueExercise>(initialCatalogue: T[], locale: Locale) {
  const [catalogue, setCatalogue] = useState(initialCatalogue);

  return {
    catalogue,
    addExercise: (exercise: CatalogueExercise) => {
      setCatalogue((current) => addToCatalogue(current, exercise, locale));
    },
    updateExercise: (update: CustomExerciseUpdate) => {
      setCatalogue((current) => updateInCatalogue(current, update, locale));
    },
    /** The row stays, because a saved plan can contain it and its completed sets still count for recovery. */
    markExerciseDeleted: (exerciseId: string) => {
      setCatalogue((current) => current.map((item) => (item.id === exerciseId ? { ...item, isDeleted: true } : item)));
    },
  };
}
