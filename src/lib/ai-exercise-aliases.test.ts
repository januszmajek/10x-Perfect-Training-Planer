import assert from "node:assert/strict";
import test from "node:test";
import { aliasExerciseIds } from "./ai-exercise-aliases.ts";
import { buildAiWorkoutResponseSchema } from "./ai-workout-contract.ts";

const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

void test("gives each UUID one alias in the prompt and in the allowed list", () => {
  const user = `Fixed: ${JSON.stringify({ fixed: [{ id: id(1) }], candidates: [{ id: id(2) }, { id: id(3) }, { id: id(2) }] })}`;
  const aliases = aliasExerciseIds(user, [id(3), id(2), id(4)]);

  assert.equal(aliases.user, 'Fixed: {"fixed":[{"id":"fixed1"}],"candidates":[{"id":"e1"},{"id":"e2"},{"id":"e1"}]}');
  assert.deepEqual(aliases.allowedExerciseIds, ["e1", "e2", "e3"]);

  // The model must not return a fixed exercise, so its alias stays unknown.
  const picks = '{"exercises":[{"exerciseId":"e2"},{"exerciseId":"e3"},{"exerciseId":"fixed1"}]}';
  assert.deepEqual(JSON.parse(aliases.restore(picks)), {
    exercises: [{ exerciseId: id(3) }, { exerciseId: id(4) }, { exerciseId: "fixed1" }],
  });
});

void test("sends the same response schema for every set of exercises with the same size", () => {
  const schemaFor = (fixed: number[], candidates: number[], allowed: number[]) => {
    const user = JSON.stringify({ fixed: fixed.map(id), candidates: candidates.map(id) });
    const { allowedExerciseIds } = aliasExerciseIds(user, allowed.map(id));
    return JSON.stringify(buildAiWorkoutResponseSchema(allowedExerciseIds, { min: 5, max: 7 }));
  };
  const schema = schemaFor([], [1, 2, 3], [3, 1, 2]);

  assert.equal(schemaFor([], [7, 8, 9], [9, 8, 7]), schema);
  assert.equal(schemaFor([1, 2], [4, 5, 6], [5, 6, 4]), schema);
  assert.notEqual(schemaFor([], [1, 2], [1, 2]), schema);
});

void test("restores every alias exactly, also when one alias is the start of another", () => {
  const ids = Array.from({ length: 60 }, (_, index) => id(index + 1));
  const aliases = aliasExerciseIds("catalogue", ids);
  const exercises = (exerciseIds: string[]) => exerciseIds.map((exerciseId) => ({ exerciseId, sets: 3, reps: 10 }));

  assert.equal(new Set(aliases.allowedExerciseIds).size, 60);
  assert.deepEqual(JSON.parse(aliases.restore(JSON.stringify({ exercises: exercises(aliases.allowedExerciseIds) }))), {
    exercises: exercises(ids),
  });
});

void test("leaves unknown IDs, wrong shapes and invalid JSON for the validators to reject", () => {
  const { restore } = aliasExerciseIds("catalogue", [id(1)]);
  for (const content of [
    '{"exercises":[{"exerciseId":"e2","sets":3,"reps":10}]}',
    '{"exercises":[{"exerciseId":"E1","sets":3,"reps":10}]}',
    '{"exercises":[{"exerciseId":" e1","sets":3,"reps":10}]}',
    '{"exercises":[{"exerciseId":1,"sets":3,"reps":10},null,"e1"]}',
    '{"exercises":{"exerciseId":"e1"}}',
    '{"exercises":[],"note":"e1"}',
    "[]",
    "null",
    "not e1 json",
    '{"exercises":[{"exerciseId":"e1"',
  ]) {
    assert.equal(restore(content), content);
  }
  assert.equal(
    restore('{"exercises":[{"exerciseId":"e1","sets":3,"reps":10,"note":"e1"}],"extra":"e1"}'),
    `{"exercises":[{"exerciseId":"${id(1)}","sets":3,"reps":10,"note":"e1"}],"extra":"e1"}`,
  );
});
