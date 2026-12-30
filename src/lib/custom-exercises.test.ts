import assert from "node:assert/strict";
import test from "node:test";
import {
  createCustomExercise,
  normalizeCustomExerciseName,
  parseCustomExerciseRequest,
  parseCustomExerciseResponse,
} from "./custom-exercises.ts";
import { failureResponse } from "./workout-api.ts";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const EXERCISE_ID = "00000000-0000-4000-8000-000000000002";
const NAME = "Private Landmine Press";

const REQUEST = {
  version: 1,
  exerciseId: EXERCISE_ID,
  name: NAME,
  equipment: "barbell",
  primaryMuscles: ["chest"],
  secondaryMuscles: [] as string[],
} as const;

const ROW = {
  id: EXERCISE_ID,
  name: NAME,
  equipment: "barbell",
  movement_pattern: null,
  owner_id: USER_ID,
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

void test("accepts only the exact version 1 request", () => {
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
    { version: 2 },
    { version: "1" },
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
    { exercise: { ...exercise, muscles: [{ code: "chest" }] } },
  ]) {
    assert.equal(parseCustomExerciseResponse(answer, EXERCISE_ID), null, JSON.stringify(answer));
  }
});
