import assert from "node:assert/strict";
import test from "node:test";
import { updatePlannedWorkout } from "./planned-workouts.ts";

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
