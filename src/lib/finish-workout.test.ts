import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { finishWorkout, type SavedPlan } from "./finish-workout.ts";

const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const item = (number: number) => ({ exerciseId: id(number), sets: 3, reps: 10 });
const plan: SavedPlan = { id: id(900), revision: 4, exercises: [item(1), item(2)] };

const serverPlan = (numbers: number[], revision: number, workout = 900) => ({
  id: id(workout),
  origin: "manual",
  revision,
  createdAt: "2027-01-02T10:00:00.000Z",
  exercises: numbers.map((number, position) => ({ ...item(number), name: `Exercise ${String(number)}`, position })),
});
const state = (currentPlan: unknown, expectedWorkoutState: string) =>
  Response.json({ currentPlan, expectedWorkoutState });
const failure = (code: string, status = 409) => Response.json({ code, requestId: "req-1" }, { status });

let calls: { method: string; body: Record<string, unknown> | null }[] = [];
let answers: (Response | Error)[] = [];
let storage: Map<string, string>;
const realFetch = globalThis.fetch;

beforeEach(() => {
  calls = [];
  storage = new Map();
  Object.assign(globalThis, {
    window: {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
      },
    },
  });
  globalThis.fetch = (_input, init) => {
    calls.push({
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null,
    });
    const answer = answers.shift();
    if (!answer) return Promise.reject(new Error("UNEXPECTED_REQUEST"));
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  Reflect.deleteProperty(globalThis, "window");
  assert.equal(answers.length, 0);
});

async function finish(recorded = [item(1)], from = plan) {
  calls = [];
  let saved = from;
  const result = await finishWorkout(from, recorded, (next) => {
    saved = next;
  });
  return { result, saved, methods: calls.map(({ method }) => method) };
}

void test("a workout without changes is only completed", async () => {
  answers = [new Response(null, { status: 204 })];
  const { result, methods } = await finish([item(1), item(2)]);
  assert.deepEqual(result, { kind: "completed" });
  assert.deepEqual(methods, ["PATCH"]);
  assert.deepEqual(calls[0].body, { version: 1, expectedWorkoutId: plan.id, expectedRevision: 4 });
});

void test("skipped exercises leave the plan before the completion with the new revision", async () => {
  answers = [Response.json({ workoutId: plan.id, revision: 5 }), new Response(null, { status: 204 })];
  const { result, methods } = await finish();
  assert.deepEqual(result, { kind: "completed" });
  assert.deepEqual(methods, ["PUT", "PATCH"]);
  assert.deepEqual(calls[0].body?.exercises, [item(1)]);
  assert.equal(calls[1].body?.expectedRevision, 5);
});

void test("a retry after a failed completion does not save the plan again", async () => {
  answers = [Response.json({ workoutId: plan.id, revision: 5 }), failure("persistence_failed", 500)];
  const first = await finish();
  assert.deepEqual(first.result, { kind: "failed", code: "persistence_failed", requestId: "req-1" });
  assert.equal(storage.size, 0);

  answers = [new Response(null, { status: 204 })];
  const second = await finish([item(1)], first.saved);
  assert.deepEqual(second.result, { kind: "completed" });
  assert.deepEqual(second.methods, ["PATCH"]);
  assert.equal(calls[0].body?.expectedRevision, 5);
});

void test("a lost save answer goes on when the server has exactly this plan", async () => {
  answers = [new TypeError("offline"), state(serverPlan([1], 5), "planned"), new Response(null, { status: 204 })];
  const { result, methods } = await finish();
  assert.deepEqual(result, { kind: "completed" });
  assert.deepEqual(methods, ["PUT", "GET", "PATCH"]);
});

void test("no connection leaves everything as it was", async () => {
  answers = [new TypeError("offline"), new TypeError("offline")];
  const { result, saved } = await finish();
  assert.deepEqual(result, { kind: "failed", code: "network", requestId: null });
  assert.equal(saved, plan);
});

void test("an edit from elsewhere stops the finish before anything is recorded", async () => {
  answers = [failure("stale_plan"), state(serverPlan([1, 3], 6), "planned")];
  const { result, methods } = await finish();
  assert.equal(result.kind, "edited");
  assert.deepEqual(methods, ["PUT", "GET"]);
});

void test("a workout that was completed or replaced elsewhere is gone", async () => {
  answers = [failure("stale_plan"), state(serverPlan([1], 1, 901), "absent")];
  assert.deepEqual((await finish()).result, { kind: "gone" });
  answers = [failure("stale_plan"), state(null, "completed")];
  assert.deepEqual((await finish()).result, { kind: "gone" });
});

void test("a lost completion answer is checked on the server", async () => {
  const everything = [item(1), item(2)];
  answers = [new TypeError("offline"), state(null, "completed")];
  assert.deepEqual((await finish(everything)).result, { kind: "completed" });
  answers = [new TypeError("offline"), state(serverPlan([1, 2], 4), "planned")];
  assert.deepEqual((await finish(everything)).result, { kind: "failed", code: "network", requestId: null });
  answers = [new TypeError("offline"), new TypeError("offline")];
  assert.deepEqual((await finish(everything)).result, { kind: "failed", code: "unconfirmed", requestId: null });
});
