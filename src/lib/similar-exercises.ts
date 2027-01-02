import type { CatalogueExercise } from "./manual-workout-builder.ts";

const musclesOf = (exercise: CatalogueExercise, role: "primary" | "secondary") =>
  new Set(exercise.muscles.filter((muscle) => muscle.role === role).map(({ code }) => code));

/**
 * Splits exercises into the ones that train the same primary muscles as the target, best match first, and the rest in
 * the given order.
 */
export function splitBySimilarity<T extends CatalogueExercise>(
  exercises: readonly T[],
  target: CatalogueExercise,
): { similar: T[]; others: T[] } {
  const primary = musclesOf(target, "primary");
  const secondary = musclesOf(target, "secondary");
  const scored = exercises.map((exercise) => {
    const own = musclesOf(exercise, "primary");
    const shared = [...own].filter((code) => primary.has(code)).length;
    const score =
      shared * 10 -
      (own.size - shared) * 3 +
      [...musclesOf(exercise, "secondary")].filter((code) => secondary.has(code)).length +
      (exercise.movementPattern !== null && exercise.movementPattern === target.movementPattern ? 2 : 0);
    return { exercise, shared, score };
  });
  return {
    similar: scored
      .filter(({ shared }) => shared > 0)
      .sort((left, right) => right.score - left.score)
      .map(({ exercise }) => exercise),
    others: scored.filter(({ shared }) => shared === 0).map(({ exercise }) => exercise),
  };
}
