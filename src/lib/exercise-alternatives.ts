import { filterCatalogue, type CatalogueExercise } from "./manual-workout-builder.ts";
import type { RecoveryAwareCatalogueExercise } from "./recovery-aware-catalogue.ts";

export interface ExerciseAlternative<T extends CatalogueExercise = CatalogueExercise> {
  exercise: T;
  /** True when it trains at least one primary muscle of the exercise that it replaces. */
  sameMuscles: boolean;
  recovering: boolean;
}

function musclesOf(exercise: CatalogueExercise, role: "primary" | "secondary"): Set<string> {
  return new Set(exercise.muscles.filter((muscle) => muscle.role === role).map(({ code }) => code));
}

function countShared(left: ReadonlySet<string>, right: ReadonlySet<string>): number {
  return [...left].filter((code) => right.has(code)).length;
}

function isRecovering(exercise: CatalogueExercise): boolean {
  return "recovery" in exercise && (exercise as RecoveryAwareCatalogueExercise).recovery.state === "recovering";
}

/** A high score means "trains the same thing". Equipment does not count: a busy machine is a common reason to swap. */
function similarity(target: CatalogueExercise, candidate: CatalogueExercise): number {
  const targetPrimary = musclesOf(target, "primary");
  const candidatePrimary = musclesOf(candidate, "primary");
  const shared = countShared(targetPrimary, candidatePrimary);
  const union = targetPrimary.size + candidatePrimary.size - shared;
  const primary = union === 0 ? 0 : shared / union;
  const secondary = countShared(musclesOf(target, "secondary"), musclesOf(candidate, "secondary"));
  const movement = target.movementPattern !== null && target.movementPattern === candidate.movementPattern ? 1 : 0;
  return primary * 100 + secondary * 5 + movement * 10;
}

/**
 * The exercises that can take a place on the board, the best first. For a replacement these are the exercises for the
 * same muscles. Without a target they are the exercises for muscles that today's workout does not train yet.
 */
export function rankAlternatives<T extends CatalogueExercise>(
  catalogue: readonly T[],
  { target, usedIds, search = "" }: { target: T | null; usedIds: ReadonlySet<string>; search?: string },
): ExerciseAlternative<T>[] {
  const trained = new Set(
    catalogue.filter(({ id }) => usedIds.has(id)).flatMap((exercise) => [...musclesOf(exercise, "primary")]),
  );
  const targetPrimary = target ? musclesOf(target, "primary") : null;

  return filterCatalogue(catalogue, { search, muscleGroups: [], equipment: [] })
    .filter(({ id, isDeleted }) => !isDeleted && !usedIds.has(id))
    .map((exercise) => {
      const primary = musclesOf(exercise, "primary");
      const recovering = isRecovering(exercise);
      const score = target
        ? similarity(target, exercise) - (recovering ? 1 : 0)
        : (countShared(primary, trained) === 0 ? 10 : 0) - (recovering ? 20 : 0);
      return {
        score,
        value: { exercise, recovering, sameMuscles: targetPrimary !== null && countShared(targetPrimary, primary) > 0 },
      };
    })
    .sort((left, right) => right.score - left.score)
    .map(({ value }) => value);
}
