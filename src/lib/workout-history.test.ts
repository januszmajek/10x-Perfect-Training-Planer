import assert from "node:assert/strict";
import test from "node:test";
import {
  buildHistoryMembershipSelect,
  buildWorkoutHistoryCursorPredicate,
  historyMembershipFilters,
} from "./workout-history-query.ts";
import { loadHistoryWithMuscleOptions } from "./workout-history.ts";

void test("quotes ISO timestamps in PostgREST cursor continuation predicates", () => {
  assert.equal(
    buildWorkoutHistoryCursorPredicate({
      completedAt: "2026-09-03T08:15:30.000Z",
      id: "00000000-0000-0000-0000-000000000001",
    }),
    'completed_at.lt."2026-09-03T08:15:30.000Z",and(completed_at.eq."2026-09-03T08:15:30.000Z",id.lt.00000000-0000-0000-0000-000000000001)',
  );
});

void test("builds one required inner membership path per selected muscle", () => {
  assert.equal(buildHistoryMembershipSelect([]), "id,completed_at");
  assert.deepEqual(historyMembershipFilters(["chest", "triceps"]), [
    { alias: "muscle_match_0", code: "chest" },
    { alias: "muscle_match_1", code: "triceps" },
  ]);
  assert.equal(
    buildHistoryMembershipSelect(["chest", "triceps"]),
    "id,completed_at,muscle_match_0:workout_exercises!inner(exercises!inner(exercise_muscle_groups!inner(muscle_group_code))),muscle_match_1:workout_exercises!inner(exercises!inner(exercise_muscle_groups!inner(muscle_group_code)))",
  );
});

const MUSCLES = [{ code: "chest", name: "Chest" }];

function historyClient(options: unknown, membership: unknown) {
  const started: string[] = [];
  const chain = (result: unknown) => {
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "order", "limit", "gte", "lt", "in", "or"]) builder[method] = () => builder;
    builder.then = (...handlers: [never, never]) => Promise.resolve(result).then(...handlers);
    return builder;
  };
  return {
    started,
    client: {
      from(table: string) {
        started.push(table);
        return chain(table === "workouts" ? membership : options);
      },
    } as never,
  };
}

void test("starts the muscle options and the history query together", () => {
  const pending = new Promise(() => undefined);
  const { client, started } = historyClient(pending, pending);
  void loadHistoryWithMuscleOptions(client, "user", new URLSearchParams("muscle=chest"), false);
  assert.deepEqual(started.sort(), ["muscle_groups", "workouts"]);
});

void test("returns the options without waiting for a history query that the caller may reject", async () => {
  const { client } = historyClient({ data: MUSCLES, error: null }, new Promise(() => undefined));
  const result = await loadHistoryWithMuscleOptions(client, "user", new URLSearchParams("muscle=nope"), false);
  assert.deepEqual(result.options, { ok: true, data: [{ code: "chest", name: "Chest" }] });
});

void test("does not query history for a URL that no set of muscle options can make valid", async () => {
  for (const [search, rejectUnknown] of [
    ["cursor=x", false],
    ["muscle=NOT%20A%20CODE", false],
    ["other=1", true],
  ] as const) {
    const { client, started } = historyClient({ data: MUSCLES, error: null }, null);
    const result = await loadHistoryWithMuscleOptions(client, "user", new URLSearchParams(search), rejectUnknown);
    assert.equal(result.history, null);
    assert.deepEqual(started, ["muscle_groups"]);
  }
});

void test("reads the muscle options from the muscle groups, sorted by name", async () => {
  const rows = [
    { code: "triceps", name: "Triceps" },
    { code: "chest", name: "Chest" },
  ];
  const { client } = historyClient({ data: rows, error: null }, { data: [], error: null });
  const result = await loadHistoryWithMuscleOptions(client, "user", new URLSearchParams(), false);
  assert.deepEqual(result.options, { ok: true, data: [rows[1], rows[0]] });
});
