import assert from "node:assert/strict";
import test from "node:test";
import { rankAlternatives } from "./exercise-alternatives.ts";
import type { CatalogueExercise, EquipmentType } from "./manual-workout-builder.ts";

function exercise(
  id: string,
  primary: string,
  options: { equipment?: EquipmentType; secondary?: string; recovering?: boolean; isDeleted?: boolean } = {},
): CatalogueExercise {
  const muscle = (code: string, role: "primary" | "secondary") => ({
    code,
    name: code,
    category: "upper_body" as const,
    role,
    recoveryHours: 48,
  });
  return {
    id,
    name: id,
    equipment: options.equipment ?? "barbell",
    movementPattern: null,
    isCustom: false,
    isDeleted: options.isDeleted ?? false,
    muscles: [
      muscle(primary, "primary"),
      ...(options.secondary === undefined ? [] : [muscle(options.secondary, "secondary")]),
    ],
    ...(options.recovering === undefined
      ? {}
      : { recovery: { state: options.recovering ? "recovering" : "ready", recoveringMuscles: [] } }),
  };
}

const bench = exercise("Bench", "chest", { secondary: "triceps" });
const ids = (list: ReturnType<typeof rankAlternatives>) => list.map(({ exercise: { id } }) => id);

void test("exercises for the same muscles come first and are marked", () => {
  const list = rankAlternatives(
    [exercise("Curl", "biceps"), bench, exercise("Dip", "chest", { secondary: "triceps" }), exercise("Fly", "chest")],
    { target: bench, usedIds: new Set(["Bench"]), search: "" },
  );
  assert.deepEqual(ids(list), ["Dip", "Fly", "Curl"]);
  assert.deepEqual(
    list.map(({ sameMuscles }) => sameMuscles),
    [true, true, false],
  );
});

void test("used and deleted exercises are not offered", () => {
  const list = rankAlternatives(
    [bench, exercise("Fly", "chest"), exercise("Dip", "chest", { isDeleted: true }), exercise("Press", "chest")],
    { target: bench, usedIds: new Set(["Bench", "Fly"]), search: "" },
  );
  assert.deepEqual(ids(list), ["Press"]);
});

void test("the search covers the whole catalogue", () => {
  const list = rankAlternatives([bench, exercise("Fly", "chest"), exercise("Curl", "biceps")], {
    target: bench,
    usedIds: new Set(["Bench"]),
    search: "cur",
  });
  assert.deepEqual(ids(list), ["Curl"]);
});

void test("a recovering exercise is marked", () => {
  const [first] = rankAlternatives([exercise("Fly", "chest", { recovering: true })], {
    target: null,
    usedIds: new Set(),
    search: "",
  });
  assert.equal(first.recovering, true);
});
