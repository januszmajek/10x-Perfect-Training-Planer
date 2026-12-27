import assert from "node:assert/strict";
import test from "node:test";
import type { AiExercisePreference } from "./ai-workout-feedback-client.ts";
import { MAX_PARALLEL_PREFERENCE_SAVES, createAiWorkoutPreferenceQueue } from "./ai-workout-preference-queue.ts";

interface Call {
  id: string;
  preference: AiExercisePreference;
  answer: () => Promise<void>;
  fail: () => Promise<void>;
  reject: () => Promise<void>;
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

function setup(initial: Record<string, "liked" | "dont_suggest"> = {}) {
  const calls: Call[] = [];
  const queue = createAiWorkoutPreferenceQueue(
    initial,
    (id, preference) =>
      new Promise((resolve, reject) => {
        const finish = (action: () => void) => () => {
          action();
          return tick();
        };
        calls.push({
          id,
          preference,
          answer: finish(() => {
            resolve(preference);
          }),
          fail: finish(() => {
            resolve(undefined);
          }),
          reject: finish(() => {
            reject(new Error("dropped"));
          }),
        });
      }),
  );
  const shown = (id: string) => queue.getSnapshot().preferences[id] ?? "neutral";
  const sent = () => calls.map(({ id, preference }) => [id, preference]);
  return { queue, calls, shown, sent };
}

void test("shows a tap at once and sends it in the same turn", async () => {
  const { queue, calls, shown, sent } = setup();
  let notifications = 0;
  queue.subscribe(() => notifications++);
  queue.toggle("a", "liked");
  assert.equal(shown("a"), "liked");
  assert.deepEqual(sent(), [["a", "liked"]]);
  await calls[0].answer();
  assert.equal(shown("a"), "liked");
  assert.equal(notifications, 1, "a confirmed save must not render the catalogue again");
});

void test("a fast double tap ends neutral on screen and on the server", async () => {
  const { queue, calls, shown, sent } = setup();
  queue.toggle("a", "liked");
  queue.toggle("a", "liked");
  assert.equal(shown("a"), "neutral");
  assert.equal(calls.length, 1, "the second save waits, so the two cannot change order");
  await calls[0].answer();
  assert.deepEqual(sent(), [
    ["a", "liked"],
    ["a", null],
  ]);
  await calls[1].answer();
  assert.equal(shown("a"), "neutral");
  assert.equal(calls.length, 2);
});

void test("the last tap wins and taps in between are skipped", async () => {
  const { queue, calls, shown, sent } = setup();
  queue.toggle("a", "liked");
  queue.toggle("a", "liked");
  queue.toggle("a", "liked");
  queue.toggle("a", "dont_suggest");
  assert.equal(shown("a"), "dont_suggest");
  await calls[0].answer();
  assert.equal(shown("a"), "dont_suggest", "an older answer must not change the screen");
  assert.deepEqual(sent(), [
    ["a", "liked"],
    ["a", "dont_suggest"],
  ]);
  await calls[1].answer();
  assert.equal(calls.length, 2);
});

void test("answers for different exercises can arrive in any order", async () => {
  const { queue, calls, shown } = setup({ b: "liked" });
  queue.toggle("a", "liked");
  queue.toggle("b", "dont_suggest");
  queue.toggle("c", "dont_suggest");
  await calls[2].answer();
  await calls[1].fail();
  await calls[0].answer();
  assert.deepEqual([shown("a"), shown("b"), shown("c")], ["liked", "liked", "dont_suggest"]);
  assert.deepEqual([...queue.getSnapshot().failedExerciseIds], ["b"]);
});

void test("limits parallel saves, keeps the tap order, and saves every tap", async () => {
  const { queue, calls } = setup();
  const ids = Array.from({ length: 10 }, (_, index) => `e${index}`);
  ids.forEach((id) => {
    queue.toggle(id, "liked");
  });
  assert.equal(calls.length, MAX_PARALLEL_PREFERENCE_SAVES);
  for (let index = 0; index < ids.length; index++) {
    assert.ok(calls.length <= index + MAX_PARALLEL_PREFERENCE_SAVES);
    await (index === 4 ? calls[index].fail() : calls[index].answer());
  }
  assert.deepEqual(
    calls.map(({ id }) => id),
    ids,
  );
  assert.deepEqual([...queue.getSnapshot().failedExerciseIds], ["e4"], "one failure must not stop the queue");
});

void test("a held tap that is taken back is never sent", async () => {
  const { queue, calls } = setup();
  ["a", "b", "c", "d"].forEach((id) => {
    queue.toggle(id, "liked");
  });
  queue.toggle("e", "liked");
  queue.toggle("e", "liked");
  await calls[0].answer();
  assert.equal(calls.length, 4);
});

void test("a failure restores the last confirmed value, not the value before the page loaded", async () => {
  const { queue, calls, shown } = setup();
  queue.toggle("a", "liked");
  await calls[0].answer();
  queue.toggle("a", "dont_suggest");
  await calls[1].reject();
  assert.equal(shown("a"), "liked");
  assert.equal(queue.getSnapshot().failureCount, 1);
});

void test("a failed save that a newer tap replaced is silent, and the newer tap is still sent", async () => {
  const { queue, calls, shown, sent } = setup();
  queue.toggle("a", "dont_suggest");
  queue.toggle("a", "dont_suggest");
  await calls[0].reject();
  // The dropped save can have reached the database, so "neutral" is sent although it equals the confirmed value.
  assert.deepEqual(sent(), [
    ["a", "dont_suggest"],
    ["a", null],
  ]);
  assert.equal(queue.getSnapshot().failureCount, 0);
  await calls[1].fail();
  assert.equal(shown("a"), "neutral");
  assert.equal(queue.getSnapshot().failureCount, 1);
  assert.equal(calls.length, 2, "a failure must not retry by itself");
});

void test("a wrong value in the answer is a failure and cannot start an endless loop", async () => {
  let calls = 0;
  const queue = createAiWorkoutPreferenceQueue({}, () => {
    calls++;
    return Promise.resolve("dont_suggest");
  });
  queue.toggle("a", "liked");
  assert.equal(await queue.whenSettled(), false);
  assert.equal(calls, 1);
  assert.equal(queue.getSnapshot().preferences.a, "neutral");
});

void test("another tap keeps an older error, and a new tap on the failed exercise clears it", async () => {
  const { queue, calls } = setup();
  queue.toggle("a", "liked");
  await calls[0].fail();
  queue.toggle("b", "liked");
  await calls[1].answer();
  assert.deepEqual([...queue.getSnapshot().failedExerciseIds], ["a"]);
  queue.toggle("a", "liked");
  assert.equal(queue.getSnapshot().failedExerciseIds.size, 0);
  await calls[2].fail();
  assert.equal(queue.getSnapshot().failureCount, 2);
  queue.dismissFailures();
  assert.equal(queue.getSnapshot().failedExerciseIds.size, 0);
});

void test("whenSettled waits for held saves and reports only a failure during the wait", async () => {
  const { queue, calls } = setup();
  assert.equal(await queue.whenSettled(), true);
  queue.toggle("a", "liked");
  queue.toggle("a", "dont_suggest");
  let result: boolean | null = null;
  void queue.whenSettled().then((value) => (result = value));
  await calls[0].answer();
  assert.equal(result, null);
  await calls[1].answer();
  assert.equal(result, true);

  queue.toggle("a", "liked");
  const failing = queue.whenSettled();
  await calls[2].fail();
  assert.equal(await failing, false);
  assert.equal(await queue.whenSettled(), true);
});

void test("flush sends every held choice once when the page goes away", async () => {
  const { queue, calls, shown, sent } = setup();
  ["a", "b", "c", "d", "e"].forEach((id) => {
    queue.toggle(id, "liked");
  });
  queue.toggle("a", "dont_suggest");
  queue.flush();
  queue.flush();
  assert.deepEqual(sent().slice(4), [
    ["a", "dont_suggest"],
    ["e", "liked"],
  ]);

  // The page can come back from the back/forward cache, and the two answers for "a" can change places.
  await calls[4].answer();
  await calls[0].answer();
  assert.equal(shown("a"), "dont_suggest");
  await calls[1].answer();
  await calls[2].answer();
  await calls[3].answer();
  await calls[5].answer();
  assert.equal(calls.length, 6);
  assert.equal(queue.getSnapshot().failureCount, 0);
});

void test("when the newest of two parallel saves fails, the older confirmed value comes back", async () => {
  const { queue, calls, shown } = setup();
  queue.toggle("a", "liked");
  queue.toggle("a", "dont_suggest");
  queue.flush();
  await calls[1].fail();
  assert.equal(shown("a"), "dont_suggest");
  await calls[0].answer();
  assert.equal(shown("a"), "liked");
  assert.equal(queue.getSnapshot().failureCount, 1);
});
