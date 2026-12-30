import assert from "node:assert/strict";
import test from "node:test";
import { loadWorkoutBuilderData, saveManualPlannedWorkout } from "./manual-workouts.ts";

const USER_ID = "00000000-0000-0000-0000-000000000001";

function query(result: unknown, actions: unknown[]) {
  const chain = {
    eq(column: string, value: unknown) {
      actions.push(["eq", column, value]);
      return chain;
    },
    gte(column: string, value: unknown) {
      actions.push(["gte", column, value]);
      return chain;
    },
    order(column: string, options: unknown) {
      actions.push(["order", column, options]);
      return chain;
    },
    limit(value: number) {
      actions.push(["limit", value]);
      return chain;
    },
    range(from: number, to: number) {
      actions.push(["range", from, to]);
      return chain;
    },
    maybeSingle() {
      actions.push(["maybeSingle"]);
      return Promise.resolve(result);
    },
    then<TResult1 = unknown, TResult2 = never>(
      onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
    ) {
      return Promise.resolve(result).then(onfulfilled, onrejected);
    },
  };
  return chain;
}

void test("loads only the authenticated owner's bounded completed recovery history with canonical roles", async () => {
  const actions: unknown[] = [];
  const client = {
    from(table: string) {
      actions.push(["from", table]);
      return {
        select(selection: string) {
          actions.push(["select", table, selection]);
          if (table === "exercises") {
            return query(
              {
                data: [
                  {
                    id: "00000000-0000-0000-0000-000000000010",
                    name: "Bench Press",
                    equipment: "barbell",
                    movement_pattern: "push",
                    owner_id: null,
                    deleted_at: null,
                    exercise_muscle_groups: [
                      {
                        muscle_group_code: "chest",
                        role: "primary",
                        muscle_groups: { name: "Chest", category: "upper_body", recovery_hours: 48 },
                      },
                    ],
                  },
                ],
                error: null,
              },
              actions,
            );
          }
          if (selection.includes("revision")) return query({ data: null, error: null }, actions);
          return query(
            {
              data: [
                {
                  completed_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
                  workout_exercises: [
                    {
                      sets: 3,
                      exercises: {
                        exercise_muscle_groups: [
                          {
                            muscle_group_code: "chest",
                            role: "primary",
                            muscle_groups: { name: "Chest", category: "upper_body", recovery_hours: 48 },
                          },
                        ],
                      },
                    },
                  ],
                },
              ],
              error: null,
            },
            actions,
          );
        },
      };
    },
  };

  const result = await loadWorkoutBuilderData(client as never, USER_ID);

  assert.equal(result.ok, true);
  assert.equal(result.data.catalogue[0].recovery.state, "recovering");
  assert.ok(actions.some((action) => JSON.stringify(action) === JSON.stringify(["eq", "user_id", USER_ID])));
  assert.ok(actions.some((action) => JSON.stringify(action) === JSON.stringify(["eq", "status", "completed"])));
  const boundary = actions.find(
    (action) => Array.isArray(action) && action[0] === "gte" && action[1] === "completed_at",
  ) as [string, string, string] | undefined;
  assert.ok(boundary);
  assert.equal(new Date(boundary[2]).getTime() <= Date.now() - 48 * 60 * 60 * 1000, true);
  assert.ok(
    actions.some(
      (action) => Array.isArray(action) && action[0] === "select" && String(action[2]).includes("role,muscle_groups"),
    ),
  );
});

function catalogueRow(recoveryHours: number) {
  return {
    id: "00000000-0000-0000-0000-000000000010",
    name: "Bench Press",
    equipment: "barbell",
    movement_pattern: "push",
    owner_id: null,
    deleted_at: null,
    exercise_muscle_groups: [
      {
        muscle_group_code: "chest",
        role: "primary",
        muscle_groups: { name: "Chest", category: "upper_body", recovery_hours: recoveryHours },
      },
    ],
  };
}

function builderClient(results: { catalogue: unknown; plan?: unknown; recovery?: unknown }) {
  const actions: unknown[] = [];
  return {
    actions,
    client: {
      from: (table: string) => ({
        select(selection: string) {
          if (table === "exercises") return query(results.catalogue, actions);
          if (selection.includes("revision")) return query(results.plan ?? { data: null, error: null }, actions);
          return query(results.recovery ?? { data: [], error: null }, actions);
        },
      }),
    },
  };
}

function recoveryWindowsInHours(actions: unknown[]) {
  return actions.flatMap((action) =>
    Array.isArray(action) && action[0] === "gte"
      ? [Math.round((Date.now() - new Date(String(action[2])).getTime()) / 3_600_000)]
      : [],
  );
}

void test("starts the catalogue, plan, and recovery reads before any of them finishes", () => {
  const { client, actions } = builderClient({ catalogue: new Promise(() => undefined) });

  void loadWorkoutBuilderData(client as never, USER_ID);

  assert.ok(actions.some((action) => JSON.stringify(action) === JSON.stringify(["range", 0, 499])));
  assert.ok(actions.some((action) => JSON.stringify(action) === JSON.stringify(["eq", "status", "planned"])));
  assert.ok(actions.some((action) => JSON.stringify(action) === JSON.stringify(["eq", "status", "completed"])));
});

void test("reads recovery history again when a muscle recovers for longer than the expected maximum", async () => {
  const usual = builderClient({ catalogue: { data: [catalogueRow(72)], error: null } });
  assert.equal((await loadWorkoutBuilderData(usual.client as never, USER_ID)).ok, true);
  assert.deepEqual(recoveryWindowsInHours(usual.actions), [72]);

  const longer = builderClient({ catalogue: { data: [catalogueRow(96)], error: null } });
  assert.equal((await loadWorkoutBuilderData(longer.client as never, USER_ID)).ok, true);
  assert.deepEqual(recoveryWindowsInHours(longer.actions), [72, 96]);
});

void test("removes a deleted exercise from the builder unless the current plan contains it", async () => {
  const row = (id: string, deletedAt: string | null) => ({ ...catalogueRow(48), id, deleted_at: deletedAt });
  const catalogue = {
    data: [row("kept", null), row("planned", "2026-12-30T00:00:00Z"), row("gone", "2026-12-30T00:00:00Z")],
    error: null,
  };
  const plan = {
    data: {
      id: "plan",
      revision: 1,
      origin: "manual",
      created_at: "2026-12-30T00:00:00Z",
      workout_exercises: [{ exercise_id: "planned", position: 1, sets: 3, reps: 10, exercises: { name: "Old" } }],
    },
    error: null,
  };
  const ids = async (results: { catalogue: unknown; plan?: unknown }) => {
    const result = await loadWorkoutBuilderData(builderClient(results).client as never, USER_ID);
    assert.ok(result.ok);
    return result.data.catalogue.map(({ id, isDeleted }) => [id, isDeleted]);
  };

  assert.deepEqual(await ids({ catalogue, plan }), [
    ["kept", false],
    ["planned", true],
  ]);
  assert.deepEqual(await ids({ catalogue }), [["kept", false]]);
});

void test("reports builder failures in the order catalogue, plan, recovery", async () => {
  const failed = (code: string) => ({ data: null, error: { code } });
  const catalogue = { data: [catalogueRow(48)], error: null };
  const cases = [
    [{ catalogue: failed("C1"), plan: failed("P1"), recovery: failed("R1") }, "C1"],
    [{ catalogue, plan: failed("P1"), recovery: failed("R1") }, "P1"],
    [{ catalogue, recovery: failed("R1") }, "R1"],
  ] as const;
  for (const [results, technicalCode] of cases) {
    assert.deepEqual(await loadWorkoutBuilderData(builderClient(results).client as never, USER_ID), {
      ok: false,
      code: "persistence_failed",
      internal: { layer: "database", technicalCode },
    });
  }
});

void test("saves a manual workout with one call and keeps every client error code", async () => {
  const expected = {
    MW001: "confirmation_required",
    MW002: "stale_plan",
    MW003: "validation_failed",
    MW004: "unauthenticated",
    XX000: "persistence_failed",
  } as const;
  for (const [sqlState, code] of Object.entries(expected)) {
    const calls: string[] = [];
    // Only the RPC exists here, so a save that adds an Auth or catalogue call fails.
    const client = {
      rpc: (name: string) => {
        calls.push(name);
        return Promise.resolve({ data: null, error: { code: sqlState } });
      },
    };
    const result = await saveManualPlannedWorkout(client as never, USER_ID, {
      version: 1,
      replaceExisting: false,
      expectedWorkoutId: null,
      expectedRevision: null,
      exercises: [{ exerciseId: "00000000-0000-0000-0000-999999999999", sets: 3, reps: 10 }],
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, code);
    assert.deepEqual(calls, ["save_manual_planned_workout"]);
  }
});
