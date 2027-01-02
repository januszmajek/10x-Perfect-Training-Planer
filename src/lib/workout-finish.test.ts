import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { saveRecordedPlan } from "./workout-finish.ts";

const workoutId = "00000000-0000-4000-8000-000000000099";
const exerciseId = "00000000-0000-4000-8000-000000000001";
const request = { workoutId, revision: 3, items: [{ exerciseId, sets: 3, reps: 10 }] };

const plan = (revision: number, reps = 10) => ({
  currentPlan: {
    id: workoutId,
    revision,
    origin: "manual",
    createdAt: "2026-09-08T10:00:00.000Z",
    exercises: [{ exerciseId, name: "Press", position: 0, sets: 3, reps }],
  },
});

/** Each answer is a response or a lost connection. */
function answer(...answers: (Response | Error)[]) {
  return mock.method(globalThis, "fetch", () => {
    const next = answers.shift();
    return next instanceof Response ? Promise.resolve(next) : Promise.reject(next ?? new Error("No answer left."));
  });
}

afterEach(() => {
  mock.restoreAll();
});

void test("a saved plan gives the new revision", async () => {
  const fetched = answer(Response.json({ workoutId, revision: 4 }));
  assert.deepEqual(await saveRecordedPlan(request), { kind: "saved", revision: 4 });
  assert.equal(fetched.mock.callCount(), 1);
});

void test("after a lost answer, the plan on the server decides", async () => {
  answer(new TypeError("lost"), Response.json(plan(4)));
  assert.deepEqual(await saveRecordedPlan(request), { kind: "saved", revision: 4 });
});

void test("a second try after a save that nobody confirmed finds its own work", async () => {
  answer(Response.json({ code: "stale_plan", requestId: "r" }, { status: 409 }), Response.json(plan(4)));
  assert.deepEqual(await saveRecordedPlan(request), { kind: "saved", revision: 4 });
});

void test("another plan on the server is a change and not a save", async () => {
  answer(Response.json({ code: "stale_plan", requestId: "r" }, { status: 409 }), Response.json(plan(5, 12)));
  assert.deepEqual(await saveRecordedPlan(request), { kind: "changed" });
  mock.restoreAll();
  answer(Response.json({ code: "stale_plan", requestId: "r" }, { status: 409 }), Response.json({ currentPlan: null }));
  assert.deepEqual(await saveRecordedPlan(request), { kind: "changed" });
});

void test("without any connection, the user can try again", async () => {
  answer(new TypeError("lost"), new TypeError("lost"));
  assert.deepEqual(await saveRecordedPlan(request), { kind: "failed", code: "network", requestId: null });
});

void test("a refused save keeps its code and its request ID", async () => {
  answer(Response.json({ code: "validation_failed", requestId: "r-1" }, { status: 400 }));
  assert.deepEqual(await saveRecordedPlan(request), { kind: "failed", code: "validation_failed", requestId: "r-1" });
});
