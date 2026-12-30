import assert from "node:assert/strict";
import test from "node:test";
import { loadWorkoutCatalogue, updatePlannedWorkout } from "./planned-workouts.ts";

const USER_ID = "00000000-0000-0000-0000-000000000001";
const WORKOUT_ID = "00000000-0000-0000-0000-000000000002";

void test("updates a plan with one call and keeps every client error code", async () => {
  const expected = {
    PW001: "stale_plan",
    PW002: "validation_failed",
    PW003: "unauthenticated",
    XX000: "persistence_failed",
  } as const;
  for (const [sqlState, code] of Object.entries(expected)) {
    const calls: string[] = [];
    // Only the RPC exists here, so an update that adds an Auth or catalogue call fails.
    const client = {
      rpc: (name: string) => {
        calls.push(name);
        return Promise.resolve({ data: null, error: { code: sqlState } });
      },
    };
    const result = await updatePlannedWorkout(client as never, USER_ID, {
      version: 1,
      expectedWorkoutId: WORKOUT_ID,
      expectedRevision: 1,
      exercises: [{ exerciseId: "00000000-0000-0000-0000-999999999999", sets: 3, reps: 10 }],
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, code);
    assert.deepEqual(calls, ["update_planned_workout"]);
  }
});

function catalogueRow(number: number, ownerId: string | null = null) {
  return {
    id: `00000000-0000-0000-0002-${String(number).padStart(12, "0")}`,
    name: `Exercise ${String(number).padStart(4, "0")}`,
    equipment: "barbell",
    movement_pattern: null,
    owner_id: ownerId,
    deleted_at: null as string | null,
    exercise_muscle_groups: [
      {
        muscle_group_code: "chest",
        role: "primary",
        muscle_groups: { name: "Chest", category: "upper_body", recovery_hours: 48 },
      },
    ],
  };
}

function catalogueClient(rows: ReturnType<typeof catalogueRow>[], failingPage?: number) {
  const ranges: [number, number][] = [];
  const orders: string[] = [];
  let active = 0;
  let maximumActive = 0;
  const builder = {
    select: () => builder,
    order: (column: string) => {
      orders.push(column);
      return builder;
    },
    range: async (from: number, to: number) => {
      ranges.push([from, to]);
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise((resolve) => setImmediate(resolve));
      active -= 1;
      return failingPage === ranges.length
        ? { data: null, error: { code: "XX000" } }
        : { data: rows.slice(from, to + 1), error: null };
    },
  };
  return {
    ranges,
    orders,
    maximumActive: () => maximumActive,
    client: { from: () => builder } as never,
  };
}

void test("loads a catalogue of more than one page, one page after the other", async () => {
  const rows = Array.from({ length: 1001 }, (_, index) => catalogueRow(index, index === 700 ? USER_ID : null));
  const pages = catalogueClient(rows);
  const result = await loadWorkoutCatalogue(pages.client);

  assert.ok(result.ok);
  assert.deepEqual(
    result.data.map(({ id }) => id),
    rows.map(({ id }) => id),
  );
  assert.deepEqual(pages.ranges, [
    [0, 499],
    [500, 999],
    [1000, 1499],
  ]);
  assert.deepEqual(pages.orders.slice(0, 2), ["name", "id"]);
  assert.equal(pages.maximumActive(), 1);
  assert.deepEqual(
    result.data.filter(({ isCustom }) => isCustom).map(({ id }) => id),
    [rows[700].id],
  );
  assert.doesNotMatch(JSON.stringify(result.data), new RegExp(USER_ID));
});

void test("keeps deleted exercises and marks them, because saved data needs them", async () => {
  const deleted = { ...catalogueRow(2, USER_ID), deleted_at: "2026-12-30T00:00:00.000Z" };
  const result = await loadWorkoutCatalogue(catalogueClient([catalogueRow(1), deleted]).client);

  assert.ok(result.ok);
  assert.deepEqual(
    result.data.map(({ isDeleted }) => isDeleted),
    [false, true],
  );
});

void test("stops at the first page that is not full and reports a failed later page", async () => {
  const short = catalogueClient([catalogueRow(1)]);
  assert.ok((await loadWorkoutCatalogue(short.client)).ok);
  assert.equal(short.ranges.length, 1);

  const full = catalogueClient(Array.from({ length: 500 }, (_, index) => catalogueRow(index)));
  assert.ok((await loadWorkoutCatalogue(full.client)).ok);
  assert.equal(full.ranges.length, 2);

  const failing = catalogueClient(
    Array.from({ length: 600 }, (_, index) => catalogueRow(index)),
    2,
  );
  const result = await loadWorkoutCatalogue(failing.client);
  assert.equal(result.ok, false);
  assert.equal(result.code, "persistence_failed");
});
