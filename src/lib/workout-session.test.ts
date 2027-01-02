import assert from "node:assert/strict";
import test from "node:test";
import type { CurrentPlannedWorkout } from "./planned-workouts.ts";
import {
  addLane,
  bringLaneToFront,
  createSession,
  getCurrentIndex,
  getNextIndex,
  moveLane,
  parseSession,
  reconcileSession,
  replaceLane,
  selectRecordedItems,
  sendLaneToBack,
  setLaneStatus,
  type Lane,
} from "./workout-session.ts";

const id = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const KNOWN = new Set([1, 2, 3, 4, 5].map(id));

function planOf(numbers: number[], revision = 1): CurrentPlannedWorkout {
  return {
    id: "00000000-0000-4000-8000-000000000099",
    revision,
    origin: "manual",
    createdAt: "2026-09-08T10:00:00.000Z",
    exercises: numbers.map((number, position) => ({
      exerciseId: id(number),
      name: `Exercise ${number}`,
      position,
      sets: 3,
      reps: 10,
    })),
  };
}

const start = (numbers: number[]) => createSession(planOf(numbers), 1_000);
const show = (lanes: readonly Lane[]) => lanes.map(({ exerciseId, status }) => `${exerciseId.at(-1)}:${status}`);

void test("the first open lane is the current one, and the next open lane follows it", () => {
  const { lanes } = start([1, 2, 3]);
  const skipped = setLaneStatus(lanes, id(2), "skipped");
  assert.equal(getCurrentIndex(skipped), 0);
  assert.equal(getNextIndex(skipped), 2);
  const done = skipped.map((lane): Lane => ({ ...lane, status: lane.status === "todo" ? "done" : lane.status }));
  assert.equal(getCurrentIndex(done), -1);
  assert.equal(getNextIndex(done), -1);
});

void test("Later moves the exercise to the end, and Now moves it to the front of the open lanes", () => {
  const lanes = setLaneStatus(start([1, 2, 3, 4]).lanes, id(1), "done");
  assert.deepEqual(show(sendLaneToBack(lanes, id(2))), ["1:done", "3:todo", "4:todo", "2:todo"]);
  assert.deepEqual(show(bringLaneToFront(lanes, id(4))), ["1:done", "4:todo", "2:todo", "3:todo"]);
});

void test("a lane never moves in front of the finished lanes, and a finished lane never moves", () => {
  const lanes = setLaneStatus(start([1, 2, 3]).lanes, id(1), "done");
  assert.deepEqual(show(moveLane(lanes, 2, 0)), ["1:done", "3:todo", "2:todo"]);
  assert.deepEqual(show(moveLane(lanes, 0, 2)), show(lanes));
});

void test("a swap keeps the place, the sets, and the reps, and a new exercise goes to the end", () => {
  const { lanes } = start([1, 2]);
  const swapped = replaceLane(lanes, id(1), id(3));
  assert.deepEqual(swapped[0], { exerciseId: id(3), sets: 3, reps: 10, status: "todo" });
  const added = addLane(swapped, { exerciseId: id(4), sets: 2, reps: 8 });
  assert.deepEqual(show(added), ["3:todo", "2:todo", "4:todo"]);
});

void test("only the included exercises are recorded, in the order of the board and without a status", () => {
  const lanes = sendLaneToBack(start([1, 2, 3]).lanes, id(1));
  assert.deepEqual(selectRecordedItems(lanes, new Set([id(1), id(3)])), [
    { exerciseId: id(3), sets: 3, reps: 10 },
    { exerciseId: id(1), sets: 3, reps: 10 },
  ]);
});

void test("stored data that is not a correct workout is not used", () => {
  const session = start([1, 2]);
  assert.deepEqual(parseSession(JSON.parse(JSON.stringify(session))), session);
  for (const wrong of [
    null,
    "text",
    { ...session, version: 2 },
    { ...session, lanes: [] },
    { ...session, lanes: [{ ...session.lanes[0], status: "other" }] },
    { ...session, lanes: [session.lanes[0], session.lanes[0]] },
    { ...session, lanes: [{ ...session.lanes[0], sets: 0 }] },
  ]) {
    assert.equal(parseSession(wrong), null);
  }
});

void test("the progress stays as it is while the plan has the same revision", () => {
  const session = { ...start([1, 2]), lanes: setLaneStatus(start([1, 2]).lanes, id(1), "done") };
  const result = reconcileSession(session, planOf([1, 2]), KNOWN);
  assert.equal(result.result, "same");
  assert.deepEqual(show(result.session.lanes), ["1:done", "2:todo"]);
});

void test("the shorter plan of an interrupted finish is not a change by somebody else", () => {
  const lanes = setLaneStatus(setLaneStatus(start([1, 2]).lanes, id(1), "done"), id(2), "skipped");
  const session = { ...start([1, 2]), lanes, sentItems: selectRecordedItems(lanes, new Set([id(1)])) };
  const result = reconcileSession(session, planOf([1], 2), KNOWN);
  assert.equal(result.result, "same");
  assert.equal(result.session.revision, 2);
  assert.deepEqual(show(result.session.lanes), ["1:done", "2:skipped"]);
});

void test("after a change of the plan, finished work stays, removed exercises go, and new ones come last", () => {
  const lanes = setLaneStatus(start([1, 2, 3]).lanes, id(1), "done");
  const result = reconcileSession({ ...start([1, 2, 3]), lanes }, planOf([3, 4], 2), KNOWN);
  assert.equal(result.result, "changed");
  assert.equal(result.session.revision, 2);
  assert.deepEqual(show(result.session.lanes), ["1:done", "3:todo", "4:todo"]);
});
