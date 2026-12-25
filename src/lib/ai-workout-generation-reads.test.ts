import assert from "node:assert/strict";
import test from "node:test";
import { startAiGenerationReads } from "./ai-workout-generation-reads.ts";

const USER_ID = "00000000-0000-0000-0000-000000000001";

function readers(calls: string[], fail = false) {
  const read = (name: string) => () => {
    calls.push(name);
    return fail ? Promise.reject(new Error(name)) : new Promise<never>(() => undefined);
  };
  return {
    loadColdStartEligibility: read("eligibility"),
    loadWorkoutCatalogue: read("catalogue"),
    loadHistoryAwareAiProfile: read("profile"),
    loadStoredAiProviderKey: read("stored key"),
    decryptOwnedAiProviderKey: () => {
      calls.push("decrypt");
      return Promise.resolve({ ok: true as const, data: "private-key" });
    },
  };
}

void test("starts every read at once and decrypts the key only on demand", async () => {
  const calls: string[] = [];
  const reads = startAiGenerationReads({} as never, USER_ID, readers(calls));
  const started = ["eligibility", "catalogue", "profile", "stored key"];
  assert.deepEqual(calls, started);

  void reads.loadColdStartEligibility();
  void reads.loadWorkoutCatalogue();
  void reads.loadWorkoutCatalogue();
  void reads.loadHistoryAwareAiProfile();
  assert.deepEqual(calls, started, "each read runs once");

  assert.deepEqual(await reads.decryptOwnedAiProviderKey(), { ok: true, data: "private-key" });
  assert.deepEqual(calls, [...started, "decrypt"]);
});

void test("reports a rejected read only to the code that awaits it", async () => {
  // Node stops the test run on an unhandled rejection.
  const reads = startAiGenerationReads({} as never, USER_ID, readers([], true));
  await new Promise((resolve) => setTimeout(resolve, 5));
  await assert.rejects(reads.loadWorkoutCatalogue(), /catalogue/);
});
