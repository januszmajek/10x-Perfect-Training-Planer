import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  createCustomExercise,
  deleteCustomExercise,
  MOVEMENT_PATTERN_OPTIONS,
  needsMovementPattern,
  normalizeCustomExerciseName,
  parseCustomExerciseDeleteRequest,
  parseCustomExerciseDeleteResponse,
  parseCustomExerciseRequest,
  parseCustomExerciseResponse,
  parseCustomExerciseUpdateResponse,
  updateCustomExercise,
  UPPER_BODY_MUSCLE_CODES,
} from "./custom-exercises.ts";
import { failureResponse } from "./workout-api.ts";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const EXERCISE_ID = "00000000-0000-4000-8000-000000000002";
const NAME = "Private Landmine Press";

const REQUEST = {
  version: 2,
  exerciseId: EXERCISE_ID,
  name: NAME,
  equipment: "barbell",
  primaryMuscles: ["chest"],
  secondaryMuscles: [] as string[],
  movementPattern: "push",
} as const;

const ROW = {
  id: EXERCISE_ID,
  name: NAME,
  equipment: "barbell",
  movement_pattern: null,
  owner_id: USER_ID,
  deleted_at: null,
  exercise_muscle_groups: [
    {
      muscle_group_code: "chest",
      role: "primary",
      muscle_groups: { name: "Chest", category: "upper_body", recovery_hours: 48 },
    },
  ],
};

function parse(changes: Record<string, unknown>) {
  return parseCustomExerciseRequest({ ...REQUEST, ...changes });
}

function fakeClient(rpcResult: unknown, readResult: unknown = { data: ROW, error: null }) {
  const calls: unknown[] = [];
  const client = {
    rpc(name: string, args: unknown) {
      calls.push(["rpc", name, args]);
      return Promise.resolve(rpcResult);
    },
    from(table: string) {
      return {
        select() {
          return {
            eq(column: string, value: string) {
              calls.push(["read", table, column, value]);
              return { maybeSingle: () => Promise.resolve(readResult) };
            },
          };
        },
      };
    },
  };
  return { client: client as never, calls };
}

function validRequest() {
  const result = parseCustomExerciseRequest(REQUEST);
  assert.ok(result.valid);
  return result.value;
}

void test("normalizes the name to NFC with single spaces and no spaces at the ends", () => {
  assert.equal(normalizeCustomExerciseName(" \t Cafe\u0301\u00a0\u00a0 curl\r\n"), "Caf\u00e9 curl");
});

void test("accepts names in other scripts and with accents and punctuation", () => {
  for (const name of [
    "Wyciskanie na \u0142awce sko\u015bnej",
    "Жим лёжа",
    "ベンチプレス",
    "तेज़ स्क्वाट",
    "ضغط الصدر",
    'Farmer\'s walk (2x) – "heavy", 45° / #1 & more!',
    "Press \u2764\ufe0f",
  ]) {
    assert.equal(normalizeCustomExerciseName(name), name.normalize("NFC"), name);
  }
});

void test("rejects empty, control, invisible, and bidi control characters", () => {
  const rejected = ["", "   ", "\ufe0f", "\u0301"];
  for (const character of [
    "\u0000",
    "\u001b",
    "\u007f",
    "\u00ad",
    "\u034f",
    "\u061c",
    "\u115f",
    "\u180e",
    "\u200b",
    "\u200c",
    "\u200d",
    "\u200e",
    "\u200f",
    "\u202a",
    "\u202e",
    "\u2060",
    "\u2066",
    "\u2069",
    "\u3164",
    "\ufeff",
    "\ud800",
    "\u{e0041}",
  ]) {
    rejected.push(`Bench${character}Press`, `${character}Bench Press`);
  }
  for (const name of rejected) assert.equal(normalizeCustomExerciseName(name), null, JSON.stringify(name));
});

void test("limits the name to 80 code points after normalization", () => {
  assert.equal(parse({ name: "a" }).valid, true);
  assert.equal(parse({ name: "𠮷".repeat(80) }).valid, true);
  assert.equal(parse({ name: "𠮷".repeat(81) }).valid, false);
  assert.equal(parse({ name: "e\u0301".repeat(80) }).valid, true);
  assert.equal(parse({ name: `  ${"a".repeat(80)}  ` }).valid, true);
});

void test("accepts only the exact version 2 request", () => {
  assert.deepEqual(parse({ name: "  Landmine   Press ", secondaryMuscles: ["triceps"] }), {
    valid: true,
    value: { ...REQUEST, name: "Landmine Press", secondaryMuscles: ["triceps"] },
  });

  const { secondaryMuscles, ...missingKey } = REQUEST;
  assert.deepEqual(secondaryMuscles, []);
  for (const input of [null, [], "text", missingKey, { ...REQUEST, ownerId: USER_ID }]) {
    assert.equal(parseCustomExerciseRequest(input).valid, false);
  }

  for (const changes of [
    { version: 1 },
    { version: "2" },
    { exerciseId: "not-a-uuid" },
    { exerciseId: EXERCISE_ID.replace("4000", "ABCD") },
    { name: 7 },
    { equipment: "trebuchet" },
    { equipment: null },
    { primaryMuscles: [] },
    { primaryMuscles: "chest" },
    { primaryMuscles: ["Chest"] },
    { primaryMuscles: [1] },
    { secondaryMuscles: null },
    { primaryMuscles: ["chest", "chest"] },
    { secondaryMuscles: ["triceps", "triceps"] },
    { secondaryMuscles: ["chest"] },
  ]) {
    assert.equal(parse(changes).valid, false, JSON.stringify(changes));
  }
});

void test("requires a movement pattern exactly for an upper-body primary muscle", () => {
  for (const movementPattern of MOVEMENT_PATTERN_OPTIONS) {
    assert.equal(parse({ movementPattern }).valid, true);
    assert.equal(parse({ primaryMuscles: ["quads", "chest"], movementPattern }).valid, true);
    assert.equal(parse({ primaryMuscles: ["quads"], movementPattern }).valid, false);
    assert.equal(parse({ primaryMuscles: ["core"], secondaryMuscles: ["chest"], movementPattern }).valid, false);
  }
  assert.equal(parse({ movementPattern: null }).valid, false);
  assert.equal(parse({ primaryMuscles: ["quads"], movementPattern: null }).valid, true);
  for (const movementPattern of [undefined, "", "Push", "both", 1]) {
    assert.equal(parse({ movementPattern }).valid, false, JSON.stringify(movementPattern));
  }

  const { movementPattern, ...withoutKey } = REQUEST;
  assert.equal(movementPattern, "push");
  assert.equal(parseCustomExerciseRequest(withoutKey).valid, false);
});

void test("sends no movement pattern argument for an exercise without an upper-body muscle", async () => {
  const request = parse({ primaryMuscles: ["quads"], movementPattern: null });
  assert.ok(request.valid);
  const { client, calls } = fakeClient({ data: EXERCISE_ID, error: null });
  await createCustomExercise(client, USER_ID, request.value);

  const [, , args] = calls[0] as [string, string, Record<string, unknown>];
  assert.equal(args.p_movement_pattern, undefined);
});

void test("lists the upper-body muscles of the seed", () => {
  const seed = readFileSync(
    new URL("../../supabase/migrations/20260820090000_create_exercise_catalogue.sql", import.meta.url),
    "utf8",
  );
  const codes = [...seed.matchAll(/\('([a-z_]+)', '[^']+', 'upper_body', \d+\)/g)].map(([, code]) => code);

  assert.deepEqual([...UPPER_BODY_MUSCLE_CODES], codes);
  assert.equal(needsMovementPattern(["calves"]), false);
});

void test("creates the exercise and returns it in catalogue form without the owner", async () => {
  const { client, calls } = fakeClient({ data: EXERCISE_ID, error: null });
  const result = await createCustomExercise(client, USER_ID, validRequest());

  assert.deepEqual(result, {
    ok: true,
    data: {
      id: EXERCISE_ID,
      name: NAME,
      equipment: "barbell",
      movementPattern: null,
      isCustom: true,
      isDeleted: false,
      muscles: [{ code: "chest", name: "Chest", category: "upper_body", role: "primary", recoveryHours: 48 }],
    },
  });
  assert.deepEqual(calls, [
    [
      "rpc",
      "create_custom_exercise",
      {
        p_exercise_id: EXERCISE_ID,
        p_name: NAME,
        p_equipment: "barbell",
        p_primary_muscles: ["chest"],
        p_secondary_muscles: [],
        p_movement_pattern: "push",
      },
    ],
    ["read", "exercises", "id", EXERCISE_ID],
  ]);
});

void test("does not call the database without a user", async () => {
  const { client, calls } = fakeClient({ data: EXERCISE_ID, error: null });
  const result = await createCustomExercise(client, null, validRequest());

  assert.equal(result.ok, false);
  assert.equal(result.code, "unauthenticated");
  assert.deepEqual(calls, []);
});

void test("maps each RPC error and never logs the name", async (context) => {
  const log = context.mock.method(globalThis.console, "error", () => undefined);
  const cases = [
    { sqlState: "CE001", code: "name_taken", status: 409, technicalCode: "CE001" },
    { sqlState: "CE003", code: "validation_failed", status: 400, technicalCode: "CE003" },
    { sqlState: "CE004", code: "unauthenticated", status: 401, technicalCode: "CE004" },
    { sqlState: "23505", code: "persistence_failed", status: 500, technicalCode: "UNKNOWN_SQLSTATE" },
  ];

  for (const { sqlState, code, status, technicalCode } of cases) {
    const error = { code: sqlState, message: `duplicate ${NAME}`, details: NAME };
    const { client, calls } = fakeClient({ data: null, error });
    const result = await createCustomExercise(client, USER_ID, validRequest());

    assert.ok(!result.ok);
    assert.equal(result.code, code);
    assert.equal(result.internal.technicalCode, technicalCode);
    assert.equal(calls.length, 1);

    const response = failureResponse(
      "request-id",
      "create_custom_exercise",
      result.code,
      result.internal.layer,
      result.internal.technicalCode,
    );
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), { code, requestId: "request-id" });
  }

  assert.equal(log.mock.callCount(), cases.length);
  assert.ok(!JSON.stringify(log.mock.calls.map((call) => call.arguments)).includes(NAME));
});

void test("reports a failed or empty read after the create", async () => {
  for (const [readResult, technicalCode] of [
    [{ data: null, error: { code: "PGRST000", message: NAME } }, "PGRST000"],
    [{ data: null, error: null }, "CREATED_EXERCISE_MISSING"],
  ] as const) {
    const { client } = fakeClient({ data: EXERCISE_ID, error: null }, readResult);
    const result = await createCustomExercise(client, USER_ID, validRequest());

    assert.ok(!result.ok);
    assert.equal(result.code, "persistence_failed");
    assert.equal(result.internal.technicalCode, technicalCode);
  }
});

void test("rejects an RPC result with another ID", async () => {
  const { client } = fakeClient({ data: USER_ID, error: null });
  const result = await createCustomExercise(client, USER_ID, validRequest());

  assert.ok(!result.ok);
  assert.equal(result.internal.technicalCode, "INVALID_RPC_RESULT");
});

void test("reads only a success answer that describes the requested custom exercise", () => {
  const exercise = {
    id: EXERCISE_ID,
    name: NAME,
    equipment: "barbell",
    movementPattern: null,
    isCustom: true,
    isDeleted: false,
    muscles: [{ code: "chest", name: "Chest", category: "upper_body", role: "primary", recoveryHours: 48 }],
  };

  assert.deepEqual(parseCustomExerciseResponse({ exercise }, EXERCISE_ID), exercise);
  for (const answer of [
    null,
    "created",
    {},
    { exercise: null },
    { exercise: { ...exercise, id: USER_ID } },
    { exercise: { ...exercise, equipment: "sled" } },
    { exercise: { ...exercise, isCustom: false } },
    { exercise: { ...exercise, isDeleted: true } },
    { exercise: { ...exercise, muscles: [{ code: "chest" }] } },
  ]) {
    assert.equal(parseCustomExerciseResponse(answer, EXERCISE_ID), null, JSON.stringify(answer));
  }
});

function updateClient(options: { rpc?: unknown; read?: unknown; history?: unknown; policy?: unknown } = {}) {
  const calls: unknown[] = [];
  const history = options.history ?? {
    data: [
      {
        completed_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
        workout_exercises: [{ sets: 3, exercises: { exercise_muscle_groups: ROW.exercise_muscle_groups } }],
      },
    ],
    error: null,
  };
  const client = {
    rpc(name: string, args: unknown) {
      calls.push(["rpc", name, args]);
      return Promise.resolve(options.rpc ?? { data: EXERCISE_ID, error: null });
    },
    from(table: string) {
      calls.push(["read", table]);
      const chain = {
        select: () => chain,
        eq: () => chain,
        gte: () => chain,
        limit: () => chain,
        order: () => (table === "workouts" ? Promise.resolve(history) : chain),
        maybeSingle: () =>
          Promise.resolve(
            table === "exercises"
              ? (options.read ?? { data: ROW, error: null })
              : (options.policy ?? { data: { recovery_hours: 72 }, error: null }),
          ),
      };
      return chain;
    },
  };
  return { client: client as never, calls };
}

void test("edits the exercise and returns it with every muscle that recovers now", async () => {
  const { client, calls } = updateClient();
  const result = await updateCustomExercise(client, USER_ID, validRequest());

  assert.ok(result.ok);
  assert.equal(result.data.exercise.name, NAME);
  assert.equal(result.data.exercise.isDeleted, false);
  assert.equal(result.data.recoveryFailure, undefined);
  assert.deepEqual(
    result.data.recoveringMuscles?.map(({ code, name }) => [code, name]),
    [["chest", "Chest"]],
  );
  assert.deepEqual((calls[0] as unknown[]).slice(0, 2), ["rpc", "update_custom_exercise"]);
  assert.deepEqual(parseCustomExerciseUpdateResponse(JSON.parse(JSON.stringify(result.data)), EXERCISE_ID), {
    exercise: result.data.exercise,
    recoveringMuscles: result.data.recoveringMuscles,
  });
});

void test("keeps a successful edit when the recovery read fails", async () => {
  const failed = { data: null, error: { code: "XX000" } };
  for (const options of [{ history: failed }, { policy: failed }]) {
    const { client } = updateClient(options);
    const result = await updateCustomExercise(client, USER_ID, validRequest());

    assert.ok(result.ok);
    assert.equal(result.data.recoveringMuscles, null);
    assert.deepEqual(result.data.recoveryFailure, { layer: "database", technicalCode: "XX000" });
  }
});

void test("accepts only the exact delete request and rejects a null ID", () => {
  const request = { version: 1, exerciseId: EXERCISE_ID };
  assert.deepEqual(parseCustomExerciseDeleteRequest(request), { valid: true, value: request });

  for (const input of [
    null,
    [],
    { version: 1 },
    { ...request, name: NAME },
    { ...request, version: 2 },
    { ...request, exerciseId: null },
    { ...request, exerciseId: "not-a-uuid" },
  ]) {
    assert.equal(parseCustomExerciseDeleteRequest(input).valid, false, JSON.stringify(input));
  }
});

void test("deletes with one call and reads only an answer for the requested exercise", async () => {
  const { client, calls } = updateClient();
  const result = await deleteCustomExercise(client, USER_ID, { version: 1, exerciseId: EXERCISE_ID });

  assert.deepEqual(result, { ok: true, data: { exerciseId: EXERCISE_ID } });
  assert.deepEqual(calls, [["rpc", "delete_custom_exercise", { p_exercise_id: EXERCISE_ID }]]);
  assert.equal(parseCustomExerciseDeleteResponse({ exerciseId: EXERCISE_ID }, EXERCISE_ID), true);
  for (const answer of [null, "deleted", {}, { exerciseId: USER_ID }]) {
    assert.equal(parseCustomExerciseDeleteResponse(answer, EXERCISE_ID), false);
  }
});

void test("does not call the database for an edit or a delete without a user", async () => {
  const { client, calls } = updateClient();
  for (const result of [
    await updateCustomExercise(client, null, validRequest()),
    await deleteCustomExercise(client, null, { version: 1, exerciseId: EXERCISE_ID }),
  ]) {
    assert.ok(!result.ok);
    assert.equal(result.code, "unauthenticated");
  }
  assert.deepEqual(calls, []);
});

void test("maps each edit and delete error and never logs the name", async (context) => {
  const log = context.mock.method(globalThis.console, "error", () => undefined);
  const cases = [
    { sqlState: "CE001", code: "name_taken", status: 409, technicalCode: "CE001" },
    { sqlState: "CE002", code: "not_found", status: 404, technicalCode: "CE002" },
    { sqlState: "CE003", code: "validation_failed", status: 400, technicalCode: "CE003" },
    { sqlState: "CE004", code: "unauthenticated", status: 401, technicalCode: "CE004" },
    { sqlState: "23505", code: "persistence_failed", status: 500, technicalCode: "UNKNOWN_SQLSTATE" },
  ];
  const operations = [
    ["update_custom_exercise", (client: never) => updateCustomExercise(client, USER_ID, validRequest())],
    [
      "delete_custom_exercise",
      (client: never) => deleteCustomExercise(client, USER_ID, { version: 1, exerciseId: EXERCISE_ID }),
    ],
  ] as const;

  for (const [operation, run] of operations) {
    for (const { sqlState, code, status, technicalCode } of cases) {
      const error = { code: sqlState, message: `duplicate ${NAME}`, details: NAME };
      const { client, calls } = updateClient({ rpc: { data: null, error } });
      const result = await run(client);

      assert.ok(!result.ok);
      assert.equal(result.code, code);
      assert.equal(result.internal.technicalCode, technicalCode);
      assert.equal(calls.length, 1);
      const response = failureResponse(
        "request-id",
        operation,
        result.code,
        result.internal.layer,
        result.internal.technicalCode,
      );
      assert.equal(response.status, status);
      assert.deepEqual(await response.json(), { code, requestId: "request-id" });
    }

    const { client } = updateClient({ rpc: { data: USER_ID, error: null } });
    const result = await run(client);
    assert.ok(!result.ok);
    assert.equal(result.internal.technicalCode, "INVALID_RPC_RESULT");
  }

  assert.ok(!JSON.stringify(log.mock.calls.map((call) => call.arguments)).includes(NAME));
});

void test("reports a failed or empty read after the edit", async () => {
  for (const [read, technicalCode] of [
    [{ data: null, error: { code: "PGRST000", message: NAME } }, "PGRST000"],
    [{ data: null, error: null }, "UPDATED_EXERCISE_MISSING"],
  ] as const) {
    const { client } = updateClient({ read });
    const result = await updateCustomExercise(client, USER_ID, validRequest());

    assert.ok(!result.ok);
    assert.equal(result.internal.technicalCode, technicalCode);
  }
});
