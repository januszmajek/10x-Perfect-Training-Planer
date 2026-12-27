import assert from "node:assert/strict";
import test from "node:test";
import { loadCompletedWorkoutHistory } from "./workout-history.ts";

const USER_ID = "00000000-0000-0000-0000-000000000009";
const EMPTY = { data: [], error: null };

function historyClient(functionResult: unknown) {
  const calls: { target: string; args?: unknown; options?: unknown }[] = [];
  // Like the real client, this records a request only when the code awaits it.
  const chain = (call: (typeof calls)[number], result: unknown) => {
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "order", "limit", "gte", "lt", "in", "or"]) builder[method] = () => builder;
    builder.then = (...handlers: [never, never]) => {
      calls.push(call);
      return Promise.resolve(result).then(...handlers);
    };
    return builder;
  };
  return {
    calls,
    client: {
      auth: { getUser: () => Promise.resolve({ data: { user: { id: USER_ID } }, error: null }) },
      from: (target: string) => chain({ target }, EMPTY),
      rpc: (target: string, args: unknown, options: unknown) => chain({ target, args, options }, functionResult),
    } as never,
  };
}

void test("sends every history filter and the cursor to the filter function", async () => {
  const { client, calls } = historyClient(EMPTY);
  const cursor = { completedAt: "2026-09-03T08:15:30.000Z", id: "00000000-0000-0000-0000-000000000001" };
  const filters = {
    completedFrom: "2026-08-01T00:00:00.000Z",
    completedBefore: "2026-10-01T00:00:00.000Z",
    muscles: ["chest", "triceps"],
    equipment: ["barbell" as const],
  };
  assert.deepEqual(await loadCompletedWorkoutHistory(client, USER_ID, filters, cursor), {
    ok: true,
    data: { entries: [], nextCursor: null },
  });
  assert.deepEqual(calls, [
    {
      target: "find_completed_workouts",
      args: {
        p_muscles: ["chest", "triceps"],
        p_equipment: ["barbell"],
        p_limit: 26,
        p_completed_from: "2026-08-01T00:00:00.000Z",
        p_completed_before: "2026-10-01T00:00:00.000Z",
        p_cursor_completed_at: cursor.completedAt,
        p_cursor_id: cursor.id,
      },
      options: { get: true },
    },
  ]);
});

void test("reads history from the table when no exercise filter is set", async () => {
  const { client, calls } = historyClient(EMPTY);
  await loadCompletedWorkoutHistory(client, USER_ID, { muscles: [], equipment: [] });
  assert.deepEqual(calls, [{ target: "workouts" }]);
});

void test("uses the table query when the database does not have the filter function yet", async () => {
  const { client, calls } = historyClient({ data: null, error: { code: "PGRST202" } });
  const result = await loadCompletedWorkoutHistory(client, USER_ID, { muscles: ["chest"] });
  assert.equal(result.ok, true);
  assert.deepEqual(
    calls.map(({ target }) => target),
    ["find_completed_workouts", "workouts"],
  );
});

void test("reports every other filter function error instead of an empty history", async () => {
  const { client, calls } = historyClient({ data: null, error: { code: "57014" } });
  assert.deepEqual(await loadCompletedWorkoutHistory(client, USER_ID, { muscles: ["chest"] }), {
    ok: false,
    code: "persistence_failed",
    internal: { layer: "database", technicalCode: "57014" },
  });
  assert.equal(calls.length, 1);
});
