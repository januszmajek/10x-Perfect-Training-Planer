import { useState } from "react";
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

function addToCatalogue<T extends CatalogueExercise>(catalogue: readonly T[], exercise: CatalogueExercise): T[] {
  // A retry can return an exercise that is already in the list.
  const others = catalogue.filter(({ id }) => id !== exercise.id);
  const next = others.findIndex(({ name }) => name.localeCompare(exercise.name) > 0);
  others.splice(next === -1 ? others.length : next, 0, withRecovery(others, exercise));
  return others;
}

/** The server catalogue plus the exercises that the user creates on this page. */
export function useWorkoutCatalogue<T extends CatalogueExercise>(initialCatalogue: T[]) {
  const [catalogue, setCatalogue] = useState(initialCatalogue);

  return {
    catalogue,
    addExercise: (exercise: CatalogueExercise) => {
      setCatalogue((current) => addToCatalogue(current, exercise));
    },
  };
}
