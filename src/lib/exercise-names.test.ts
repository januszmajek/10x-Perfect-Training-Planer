import assert from "node:assert/strict";
import test from "node:test";
import { localizeCatalogue, localizeHistoryPage, localizePlan } from "./exercise-names.ts";
import { filterCatalogue } from "./manual-workout-builder.ts";
import { loadCurrentPlannedWorkout, mapCatalogueExercise } from "./planned-workouts.ts";
import { parseWorkoutHistoryResponse } from "./workout-history-client.ts";
import { loadCompletedWorkoutHistory } from "./workout-history.ts";

const USER_ID = "00000000-0000-0000-0000-000000000001";
const WORKOUT_ID = "00000000-0000-0000-0000-000000000002";

function id(number: number): string {
  return `00000000-0000-0000-0002-${String(number).padStart(12, "0")}`;
}

function row(number: number, name: string, namePl: string | null) {
  return mapCatalogueExercise({
    id: id(number),
    name,
    name_pl: namePl,
    equipment: "cable",
    movement_pattern: null,
    owner_id: namePl === null ? USER_ID : null,
    deleted_at: null,
    exercise_muscle_groups: [],
  });
}

// In the order of the database, which sorts by the English name.
const catalogue = [
  row(1, "Cable Curl", "Uginanie ramion na wyciągu"),
  row(2, "Lat Pulldown", "Ściąganie drążka wyciągu górnego"),
  row(3, "Łydki własne", null),
  row(4, "Plank", "Plank"),
  row(5, "Seated Calf Raise", "Wspięcia na palce siedząc"),
];

void test("keeps the names and the order in English, without a Polish field", () => {
  const english = localizeCatalogue(catalogue, "en");
  assert.deepEqual(
    english.map(({ name }) => name),
    ["Cable Curl", "Lat Pulldown", "Łydki własne", "Plank", "Seated Calf Raise"],
  );
  assert.ok(english.every((exercise) => !("namePl" in exercise) && !("englishName" in exercise)));
});

void test("gives Polish presets their name, the Polish order, and the English name for the search", () => {
  const polish = localizeCatalogue(catalogue, "pl");
  assert.deepEqual(
    polish.map(({ name, englishName }) => [name, englishName]),
    [
      ["Łydki własne", undefined],
      ["Plank", "Plank"],
      ["Ściąganie drążka wyciągu górnego", "Lat Pulldown"],
      ["Uginanie ramion na wyciągu", "Cable Curl"],
      ["Wspięcia na palce siedząc", "Seated Calf Raise"],
    ],
  );
  assert.ok(polish.every((exercise) => !("namePl" in exercise)));
  assert.ok(!("englishName" in polish[0]));
});

void test("finds a preset by both names, with or without Polish diacritics", () => {
  const found = (locale: "en" | "pl", search: string) =>
    filterCatalogue(localizeCatalogue(catalogue, locale), { search, muscleGroups: [], equipment: [] }).map(
      ({ id }) => id,
    );

  for (const search of ["Ściąganie", "sciaganie", "SCIAGANIE DRAZKA", "lat pull"]) {
    assert.deepEqual(found("pl", search), [id(2)], search);
  }
  assert.deepEqual(found("pl", "lydki"), [id(3)]);
  assert.deepEqual(found("en", "lydki"), [id(3)]);
  // English does not know the Polish names.
  assert.deepEqual(found("en", "sciaganie"), []);
});

/** Answers each query with the next result. */
function client(results: unknown[]) {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit", "in"]) builder[method] = () => builder;
  builder.maybeSingle = () => builder;
  builder.then = (...handlers: [never, never]) =>
    Promise.resolve({ data: results.shift(), error: null }).then(...handlers);
  return { from: () => builder } as never;
}

const planExercise = {
  exercise_id: id(1),
  position: 0,
  sets: 3,
  reps: 10,
  exercises: { name: "Cable Curl", name_pl: "Uginanie ramion na wyciągu", exercise_muscle_groups: [] },
};

void test("selects the name of a loaded plan and sends no Polish field", async () => {
  const result = await loadCurrentPlannedWorkout(
    client([
      {
        id: WORKOUT_ID,
        revision: 1,
        origin: "manual",
        created_at: "2026-09-08T09:00:00.000Z",
        workout_exercises: [planExercise],
      },
    ]),
    USER_ID,
  );
  assert.ok(result.ok && result.data);
  // The loader keeps the English name, because it can run before the language is known.
  assert.equal(result.data.exercises[0].name, "Cable Curl");

  for (const [locale, name] of [
    ["en", "Cable Curl"],
    ["pl", "Uginanie ramion na wyciągu"],
  ] as const) {
    assert.deepEqual(localizePlan(result.data, locale).exercises, [
      { exerciseId: id(1), name, position: 0, sets: 3, reps: 10 },
    ]);
  }
});

void test("selects the names of loaded history in the exact shape that the browser accepts", async () => {
  const completedAt = "2026-09-08T10:00:00.000Z";
  const result = await loadCompletedWorkoutHistory(
    client([
      [{ id: WORKOUT_ID, completed_at: completedAt }],
      [
        {
          id: WORKOUT_ID,
          origin: "manual",
          created_at: "2026-09-08T09:00:00.000Z",
          completed_at: completedAt,
          workout_exercises: [planExercise],
        },
      ],
    ]),
    USER_ID,
    { muscles: [] },
  );
  assert.ok(result.ok);
  assert.equal(result.data.entries[0].exercises[0].name, "Cable Curl");

  for (const [locale, name] of [
    ["en", "Cable Curl"],
    ["pl", "Uginanie ramion na wyciągu"],
  ] as const) {
    const page = localizeHistoryPage(result.data, locale);
    assert.equal(page.entries[0].exercises[0].name, name);
    // The browser check rejects an unknown key.
    assert.deepEqual(parseWorkoutHistoryResponse(JSON.parse(JSON.stringify(page))), page);
  }
});
