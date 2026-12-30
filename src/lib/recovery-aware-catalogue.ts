import type { CatalogueExercise, CatalogueMuscleTag } from "./manual-workout-builder.ts";

export type RecoveryState = "ready" | "recovering";
export type RecoveryOrder = "not-sorted" | "ready-first" | "recovering-first";

export interface CompletedRecoveryWorkout {
  completedAt: string;
  exercises: { sets: number; muscles: CatalogueMuscleTag[] }[];
}

export interface RecoveryMuscleContext {
  code: string;
  name: string;
  recoveringUntil: string;
  remainingMilliseconds: number;
}

export interface RecoveryAwareCatalogueExercise extends CatalogueExercise {
  recovery: {
    state: RecoveryState;
    recoveringMuscles: RecoveryMuscleContext[];
  };
}

export const RECOVERY_ORDER_LABELS: Record<RecoveryOrder, string> = {
  "not-sorted": "Not sorted",
  "ready-first": "Ready to go first",
  "recovering-first": "Muscles need recovery first",
};

export function nextRecoveryOrder(order: RecoveryOrder): RecoveryOrder {
  if (order === "not-sorted") return "ready-first";
  if (order === "ready-first") return "recovering-first";
  return "not-sorted";
}

export function orderRecoveryAwareCatalogue(
  catalogue: readonly RecoveryAwareCatalogueExercise[],
  order: RecoveryOrder,
): RecoveryAwareCatalogueExercise[] {
  if (order === "not-sorted") return [...catalogue];

  const firstState: RecoveryState = order === "ready-first" ? "ready" : "recovering";
  return [...catalogue].sort((left, right) => {
    if (left.recovery.state === right.recovery.state) return 0;
    return left.recovery.state === firstState ? -1 : 1;
  });
}

function validDate(value: string): number | null {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/** Every muscle that recovers at `now`, with the latest deadline of its completed primary work. */
export function projectRecoveringMuscles(
  completedWorkouts: readonly CompletedRecoveryWorkout[],
  now: Date = new Date(),
): RecoveryMuscleContext[] {
  const nowMilliseconds = now.getTime();
  const deadlines = new Map<string, { name: string; deadline: number }>();

  for (const workout of completedWorkouts) {
    const completedAt = validDate(workout.completedAt);
    if (completedAt === null) continue;

    for (const exercise of workout.exercises) {
      if (!Number.isSafeInteger(exercise.sets) || exercise.sets < 1) continue;
      for (const muscle of exercise.muscles) {
        if (muscle.role === "primary") {
          const deadline = completedAt + muscle.recoveryHours * 60 * 60 * 1000;
          if (deadline > (deadlines.get(muscle.code)?.deadline ?? 0)) {
            deadlines.set(muscle.code, { name: muscle.name, deadline });
          }
        }
      }
    }
  }

  return [...deadlines].flatMap(([code, { name, deadline }]) => {
    if (nowMilliseconds >= deadline) return [];
    return [
      {
        code,
        name,
        recoveringUntil: new Date(deadline).toISOString(),
        remainingMilliseconds: deadline - nowMilliseconds,
      },
    ];
  });
}

export function projectRecoveryAwareCatalogue(
  catalogue: readonly CatalogueExercise[],
  completedWorkouts: readonly CompletedRecoveryWorkout[],
  now: Date = new Date(),
): RecoveryAwareCatalogueExercise[] {
  const recovering = new Map(projectRecoveringMuscles(completedWorkouts, now).map((muscle) => [muscle.code, muscle]));

  return catalogue.map((exercise) => {
    const recoveringMuscles = exercise.muscles.flatMap((muscle) => {
      const context = muscle.role === "primary" ? recovering.get(muscle.code) : undefined;
      return context ? [{ ...context, name: muscle.name }] : [];
    });
    return {
      ...exercise,
      recovery: {
        state: recoveringMuscles.length ? "recovering" : "ready",
        recoveringMuscles,
      },
    };
  });
}
