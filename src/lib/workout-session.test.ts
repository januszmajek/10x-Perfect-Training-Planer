import assert from "node:assert/strict";
import test from "node:test";
import {
  addToSession,
  currentItem,
  doLater,
  doNow,
  moveInQueue,
  nextItem,
  parseSession,
  readSession,
  recordedItems,
  reconcileSession,
  replaceInSession,
  setStatus,
  startSession,
  writeSession,
  type WorkoutSession,
} from "./workout-session.ts";

const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

function plan(numbers: number[], revision = 1, workout = 900) {
  return {
    id: id(workout),
    revision,
    exercises: numbers.map((number, position) => ({
      exerciseId: id(number),
      name: `Exercise ${String(number)}`,
      position,
      sets: 3,
      reps: 10,
    })),
  };
}

const numbers = (session: WorkoutSession) => session.items.map(({ exerciseId }) => Number(exerciseId.slice(-12)));
const statuses = (session: WorkoutSession) => session.items.map(({ status }) => status);

void test("the first exercise to do is current, and marks move on to the next one", () => {
  let session = startSession(plan([1, 2, 3]));
  assert.equal(currentItem(session)?.exerciseId, id(1));
  assert.equal(nextItem(session)?.exerciseId, id(2));
  session = setStatus(session, id(1), "done");
  session = setStatus(session, id(2), "skipped");
  assert.equal(currentItem(session)?.exerciseId, id(3));
  assert.equal(nextItem(session), null);
  session = setStatus(session, id(3), "done");
  assert.equal(currentItem(session), null);
  assert.deepEqual(
    recordedItems(session).map(({ exerciseId }) => exerciseId),
    [id(1), id(3)],
  );
});

void test("later puts the current exercise last, and does nothing for the only one left", () => {
  const session = doLater(setStatus(startSession(plan([1, 2, 3])), id(1), "done"));
  assert.deepEqual(numbers(session), [1, 3, 2]);
  const last = setStatus(session, id(3), "done");
  assert.equal(doLater(last), last);
});

void test("an exercise can be done now, also after it was skipped", () => {
  const session = doNow(setStatus(startSession(plan([1, 2, 3])), id(1), "skipped"), id(1));
  assert.deepEqual(numbers(session), [1, 2, 3]);
  assert.deepEqual(statuses(session), ["todo", "todo", "todo"]);
  assert.deepEqual(numbers(doNow(session, id(3))), [3, 1, 2]);
});

void test("the queue sorts without the finished exercises", () => {
  const session = setStatus(startSession(plan([1, 2, 3, 4])), id(1), "done");
  assert.deepEqual(numbers(moveInQueue(session, 2, 0)), [1, 4, 2, 3]);
  assert.equal(moveInQueue(session, 0, 3), session);
  assert.equal(moveInQueue(session, -1, 0), session);
});

void test("replace keeps the place and the prescription, and nothing makes a duplicate", () => {
  const session = startSession(plan([1, 2]));
  assert.deepEqual(numbers(replaceInSession(session, id(1), id(5))), [5, 2]);
  assert.equal(replaceInSession(session, id(1), id(2)), session);
  assert.equal(addToSession(session, id(2)), session);
  assert.deepEqual(numbers(addToSession(session, id(6))), [1, 2, 6]);
});

void test("a stored session goes on only for the same workout and revision", () => {
  const stored = setStatus(startSession(plan([1, 2])), id(1), "done");
  assert.deepEqual(reconcileSession(stored, plan([1, 2])), { session: stored, changedElsewhere: false });
  const other = reconcileSession(stored, plan([1, 2], 1, 901));
  assert.deepEqual(statuses(other.session), ["todo", "todo"]);
  assert.equal(other.changedElsewhere, false);
});

void test("a plan that changed elsewhere wins, but trained exercises stay", () => {
  let stored = setStatus(startSession(plan([1, 2, 3, 4])), id(1), "done");
  stored = setStatus(stored, id(2), "skipped");
  const { session, changedElsewhere } = reconcileSession(stored, plan([4, 7], 2));
  assert.equal(changedElsewhere, true);
  assert.equal(session.revision, 2);
  assert.deepEqual(numbers(session), [1, 4, 7]);
  assert.deepEqual(statuses(session), ["done", "todo", "todo"]);
});

void test("damaged storage never becomes a session", () => {
  const good = { version: 1, ...startSession(plan([1, 2])) };
  assert.ok(parseSession(JSON.stringify(good)));
  for (const bad of [
    null,
    "{",
    "[]",
    JSON.stringify({ ...good, version: 2 }),
    JSON.stringify({ ...good, workoutId: "x" }),
    JSON.stringify({ ...good, revision: 0 }),
    JSON.stringify({ ...good, items: [] }),
    JSON.stringify({ ...good, items: [null] }),
    JSON.stringify({ ...good, items: [{ ...good.items[0], status: "lost" }] }),
    JSON.stringify({ ...good, items: [good.items[0], good.items[0]] }),
  ]) {
    assert.equal(parseSession(bad), null);
  }
});

void test("blocked storage is reported and does not throw", () => {
  const blocked = () => {
    throw new Error("SecurityError");
  };
  Object.assign(globalThis, { window: { localStorage: { getItem: blocked, setItem: blocked } } });
  try {
    assert.equal(writeSession(startSession(plan([1]))), false);
    assert.equal(readSession(), null);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});
