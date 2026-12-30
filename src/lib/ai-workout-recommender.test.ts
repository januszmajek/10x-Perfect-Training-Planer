import assert from "node:assert/strict";
import test from "node:test";
import { coverageOf, recommendHistoryAwareWorkout } from "./ai-workout-recommender.ts";
import type { CatalogueExercise } from "./manual-workout-builder.ts";

const NOW = new Date("2026-09-07T12:00:00.000Z");
const id = (number: number) => `00000000-0000-0000-0000-${String(number).padStart(12, "0")}`;
const exercise = (
  number: number,
  category: "upper_body" | "lower_body" | "core",
  pattern: "push" | "pull" | null = null,
): CatalogueExercise => ({
  id: id(number),
  name: `Exercise ${number}`,
  equipment: "barbell",
  movementPattern: pattern,
  isCustom: false,
  isDeleted: false,
  muscles: [{ code: `muscle-${number}`, name: `Muscle ${number}`, category, role: "primary", recoveryHours: 48 }],
});
const catalogue = [
  exercise(1, "upper_body", "push"),
  exercise(2, "upper_body", "pull"),
  exercise(3, "lower_body"),
  exercise(4, "core"),
  exercise(5, "upper_body", "push"),
  exercise(6, "upper_body", "pull"),
];
const completion = (exerciseId: string, hoursAgo = 96, count = 1) => ({
  exerciseId,
  completedCount: count,
  lastCompletedAt: new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString(),
  inLastCompletedWorkout: false,
});

void test("filters recovering and explicitly excluded exercises before every ranking decision", () => {
  const result = recommendHistoryAwareWorkout({
    catalogue,
    completions: [completion(id(1), 1), completion(id(2))],
    preferences: new Map([[id(2), "dont_suggest"]]),
    now: NOW,
  });
  assert.equal(
    result.readyCandidates.some((candidate) => candidate.id === id(1) || candidate.id === id(2)),
    false,
  );
  assert.deepEqual(result.decision, { kind: "reduced_confirmation_required", availableExerciseCount: 4 });
});

void test("treats exact recovery boundaries as ready and retains the latest recovery deadline", () => {
  const exact = recommendHistoryAwareWorkout({
    catalogue,
    completions: [completion(id(1), 48)],
    preferences: new Map(),
    now: NOW,
  });
  const latest = recommendHistoryAwareWorkout({
    catalogue,
    completions: [completion(id(1), 49), completion(id(1), 1)],
    preferences: new Map(),
    now: NOW,
  });
  assert.equal(
    exact.readyCandidates.some((candidate) => candidate.id === id(1)),
    true,
  );
  assert.equal(
    latest.readyCandidates.some((candidate) => candidate.id === id(1)),
    false,
  );
});

void test("likes boost only eligible familiar candidates and completion remains familiarity", () => {
  const result = recommendHistoryAwareWorkout({
    catalogue,
    completions: [completion(id(1), 96, 2), completion(id(2), 96, 2)],
    preferences: new Map([[id(2), "liked"]]),
    now: NOW,
  });
  assert.equal(result.readyCandidates[0].id, id(2));
  assert.deepEqual(result.readyCandidates.find((candidate) => candidate.id === id(1))?.reasons, ["familiar"]);
});

void test("keeps below-threshold unseen exercises out when enough preferred candidates remain", () => {
  const dissimilar = [
    exercise(1, "upper_body", "push"),
    exercise(2, "lower_body"),
    exercise(3, "core"),
    exercise(4, "lower_body"),
    exercise(5, "core"),
    exercise(6, "lower_body"),
  ];
  const result = recommendHistoryAwareWorkout({
    catalogue: dissimilar,
    completions: dissimilar.slice(0, 5).map(({ id: exerciseId }) => completion(exerciseId)),
    preferences: new Map(),
    now: NOW,
  });
  assert.equal(result.shortlist.filter((candidate) => candidate.reasons.includes("never_completed")).length, 0);
});

void test("returns mutually exclusive candidate-count outcomes", () => {
  assert.equal(
    recommendHistoryAwareWorkout({
      catalogue: catalogue.slice(0, 5),
      completions: catalogue.slice(0, 5).map(({ id: exerciseId }) => completion(exerciseId)),
      preferences: new Map(),
      now: NOW,
    }).decision.kind,
    "normal",
  );
  assert.equal(
    recommendHistoryAwareWorkout({
      catalogue: catalogue.slice(0, 4),
      completions: catalogue.slice(0, 4).map(({ id: exerciseId }) => completion(exerciseId)),
      preferences: new Map(),
      now: NOW,
    }).decision.kind,
    "reduced_confirmation_required",
  );
  assert.equal(
    recommendHistoryAwareWorkout({
      catalogue: catalogue.slice(0, 2),
      completions: catalogue.slice(0, 2).map(({ id: exerciseId }) => completion(exerciseId)),
      preferences: new Map(),
      now: NOW,
    }).decision.kind,
    "insufficient_recovered_candidates",
  );
});

void test("uses hard eligibility for the decision and backfills a viable shortlist", () => {
  const result = recommendHistoryAwareWorkout({
    catalogue,
    completions: [completion(id(1)), completion(id(2))],
    preferences: new Map(),
    now: NOW,
  });

  assert.equal(result.readyCandidates.length, 6);
  assert.equal(result.shortlist.length, 5);
  assert.equal(
    result.shortlist.every(({ recovery }) => recovery.state === "ready"),
    true,
  );
  assert.deepEqual(result.decision, { kind: "normal", requestedExerciseCount: { min: 5, max: 7 } });
});

void test("offers the exact reduced count when only three hard-eligible exercises remain", () => {
  const result = recommendHistoryAwareWorkout({
    catalogue,
    completions: [completion(id(1), 1), completion(id(2), 1), completion(id(3), 1)],
    preferences: new Map(),
    now: NOW,
  });

  assert.equal(result.readyCandidates.length, 3);
  assert.equal(result.shortlist.length, 3);
  assert.deepEqual(result.decision, { kind: "reduced_confirmation_required", availableExerciseCount: 3 });
});

void test("without fixed-context inputs the recommendation is unchanged and reports account-wide counts", () => {
  const input = {
    catalogue,
    completions: [completion(id(1)), completion(id(2))],
    preferences: new Map(),
    now: NOW,
  };
  const legacy = recommendHistoryAwareWorkout(input);
  assert.deepEqual(legacy.fixedCoverage, []);
  assert.equal(legacy.accountReadyCount, legacy.readyCandidates.length);
  assert.equal(legacy.explorationBudget, 2);
  assert.deepEqual([...legacy.neverCompletedIds].sort(), [id(3), id(4), id(5), id(6)]);
});

void test("fixed exercises contribute coverage regardless of eligibility and never appear as candidates", () => {
  const result = recommendHistoryAwareWorkout({
    catalogue,
    completions: [completion(id(1), 1), completion(id(2)), completion(id(3)), completion(id(4))],
    preferences: new Map([[id(4), "dont_suggest"]]),
    now: NOW,
    fixedExerciseIds: [id(1), id(4)],
    excludedExerciseIds: [id(5)],
  });
  const emitted = [...result.shortlist, ...result.readyCandidates].map((candidate) => candidate.id);
  for (const removed of [id(1), id(4), id(5)]) assert.equal(emitted.includes(removed), false);
  assert.deepEqual(result.readyCandidates.map((candidate) => candidate.id).sort(), [id(2), id(3), id(6)]);
  assert.equal(result.accountReadyCount, 4);
  assert.deepEqual(result.fixedCoverage, ["core", "upper_body_push"]);
  assert.deepEqual(result.feasibleCoverage, ["lower_body", "core", "upper_body_push", "upper_body_pull"]);
});

void test("fixed context sizes the shortlist so one kept exercise can still take six new picks", () => {
  const pool = [
    exercise(100, "upper_body", "push"),
    exercise(1, "upper_body", "push"),
    exercise(2, "upper_body", "pull"),
    exercise(3, "lower_body"),
    exercise(4, "core"),
    exercise(5, "upper_body", "pull"),
    exercise(20, "lower_body"),
    exercise(21, "core"),
    exercise(22, "lower_body"),
    exercise(23, "core"),
  ];
  const completions = [100, 1, 2, 3, 4, 5].map((number) => completion(id(number)));
  const legacy = recommendHistoryAwareWorkout({
    catalogue: pool.slice(1),
    completions,
    preferences: new Map(),
    now: NOW,
  });
  const result = recommendHistoryAwareWorkout({
    catalogue: pool,
    completions,
    preferences: new Map(),
    now: NOW,
    fixedExerciseIds: [id(100)],
    excludedExerciseIds: [],
  });
  assert.equal(legacy.shortlist.length, 5);
  const poolCount = result.readyCandidates.length;
  assert.equal(poolCount, 9);
  assert.ok(result.shortlist.length >= Math.min(poolCount, 6));
  assert.ok(
    result.shortlist.filter((candidate) => candidate.reasons.includes("never_completed")).length <=
      result.explorationBudget,
  );
});

void test("kept never-completed exercises consume the exploration budget except for a sole coverage source", () => {
  const pool = [
    exercise(1, "upper_body", "push"),
    exercise(2, "lower_body"),
    exercise(30, "core"),
    exercise(31, "lower_body"),
    exercise(40, "lower_body"),
    exercise(41, "core"),
    exercise(42, "upper_body", "pull"),
    exercise(43, "upper_body", "push"),
  ];
  const result = recommendHistoryAwareWorkout({
    catalogue: pool,
    completions: [completion(id(1)), completion(id(2))],
    preferences: new Map(),
    now: NOW,
    fixedExerciseIds: [id(30), id(31)],
    excludedExerciseIds: [],
  });
  const unseen = result.shortlist.filter((candidate) => candidate.reasons.includes("never_completed"));
  assert.deepEqual(
    unseen.map((candidate) => candidate.id),
    [id(42)],
  );
  assert.equal(result.explorationBudget, 1);
  assert.deepEqual(result.fixedCoverage, ["lower_body", "core"]);
  assert.equal(
    result.shortlist.some((candidate) => candidate.id === id(1)),
    true,
  );
  assert.ok(result.neverCompletedIds.includes(id(42)));
});

const varietyCatalogue = [
  exercise(11, "upper_body", "push"),
  exercise(12, "upper_body", "push"),
  exercise(13, "upper_body", "push"),
  exercise(14, "upper_body", "pull"),
  exercise(15, "upper_body", "pull"),
  exercise(16, "upper_body", "pull"),
  exercise(17, "lower_body"),
  exercise(18, "lower_body"),
  exercise(19, "lower_body"),
  exercise(20, "core"),
  exercise(21, "core"),
  exercise(22, "core"),
];
const varietyInput = {
  catalogue: varietyCatalogue,
  completions: varietyCatalogue.map(({ id: exerciseId }) => completion(exerciseId)),
  preferences: new Map(),
  now: NOW,
};
const shortlistIds = (result: ReturnType<typeof recommendHistoryAwareWorkout>) =>
  result.shortlist.map((candidate) => candidate.id).sort();

void test("a Mark-all penalty swaps on-screen exercises out of the shortlist when same-coverage alternatives exist", () => {
  const baseline = recommendHistoryAwareWorkout(varietyInput);
  const penalized = [id(11), id(14), id(18), id(19), id(21)];
  for (const penalizedId of penalized) assert.ok(shortlistIds(baseline).includes(penalizedId));

  const result = recommendHistoryAwareWorkout({ ...varietyInput, penalizedExerciseIds: penalized });
  assert.deepEqual(shortlistIds(result), [id(12), id(13), id(15), id(16), id(17), id(20), id(22)]);
  assert.notDeepEqual(shortlistIds(result), shortlistIds(baseline));
  assert.deepEqual(result.decision, baseline.decision);
  assert.equal(result.readyCandidates.length, baseline.readyCandidates.length);
  assert.equal(result.accountReadyCount, baseline.accountReadyCount);
  assert.deepEqual(result.feasibleCoverage, baseline.feasibleCoverage);
});

void test("a penalised exercise stays in the shortlist when it is the only source of a coverage", () => {
  const baseline = recommendHistoryAwareWorkout(varietyInput);
  const result = recommendHistoryAwareWorkout({
    ...varietyInput,
    penalizedExerciseIds: [id(20), id(21), id(22)],
  });
  const core = result.shortlist.filter((candidate) => coverageOf(candidate).includes("core"));
  assert.equal(core.length, 1);
  assert.deepEqual(result.feasibleCoverage, ["lower_body", "core", "upper_body_push", "upper_body_pull"]);
  assert.deepEqual(result.decision, baseline.decision);
  assert.equal(result.readyCandidates.length, baseline.readyCandidates.length);
});

const customExercise = (number: number, muscle = `muscle-${number}`): CatalogueExercise => ({
  ...exercise(number, "upper_body"),
  isCustom: true,
  isDeleted: false,
  muscles: [{ code: muscle, name: muscle, category: "upper_body", role: "primary", recoveryHours: 48 }],
});

void test("a completed custom exercise makes a preset for the same muscle recover", () => {
  const custom = customExercise(20, "muscle-1");
  const result = recommendHistoryAwareWorkout({
    catalogue: [...catalogue, custom],
    completions: [completion(custom.id, 1)],
    preferences: new Map(),
    now: NOW,
  });
  assert.equal(
    result.readyCandidates.some((candidate) => candidate.id === id(1)),
    false,
  );
  assert.equal(result.readyCandidates.length, catalogue.length - 1);
});

void test("a custom exercise follows the preset rules for ready counts, Like and Don't recommend", () => {
  const customs = [customExercise(20), customExercise(21), customExercise(22)];
  const input = {
    catalogue: [...catalogue.slice(0, 2), ...customs],
    completions: [completion(id(1)), completion(id(2))],
    now: NOW,
  };
  const liked = recommendHistoryAwareWorkout({ ...input, preferences: new Map([[id(21), "liked" as const]]) });
  assert.equal(liked.accountReadyCount, 5);
  assert.deepEqual(liked.decision, { kind: "normal", requestedExerciseCount: { min: 5, max: 7 } });
  assert.deepEqual(liked.shortlist.find((candidate) => candidate.id === id(21))?.reasons, ["liked"]);

  const rejected = recommendHistoryAwareWorkout({
    ...input,
    preferences: new Map([[id(21), "dont_suggest" as const]]),
  });
  assert.equal(
    rejected.readyCandidates.some((candidate) => candidate.id === id(21)),
    false,
  );
  assert.deepEqual(rejected.decision, { kind: "reduced_confirmation_required", availableExerciseCount: 4 });
});

void test("a liked custom exercise gets the preset boost", () => {
  const custom = customExercise(20);
  const result = recommendHistoryAwareWorkout({
    catalogue: [...catalogue, custom],
    completions: [completion(id(1)), completion(custom.id)],
    preferences: new Map([[custom.id, "liked"]]),
    now: NOW,
  });
  assert.equal(result.readyCandidates[0].id, custom.id);
});

void test("a recovering custom exercise is not a candidate", () => {
  const custom = customExercise(20);
  const result = recommendHistoryAwareWorkout({
    catalogue: [...catalogue, custom],
    completions: [completion(custom.id, 1)],
    preferences: new Map([[custom.id, "liked"]]),
    now: NOW,
  });
  assert.equal(
    result.readyCandidates.some((candidate) => candidate.id === custom.id),
    false,
  );
});

void test("a custom push or pull fills its coverage alone, and one without a direction does not", () => {
  const lower = [catalogue[2], catalogue[3]];
  for (const movementPattern of ["push", "pull", "neither", null] as const) {
    const custom = { ...customExercise(20), movementPattern };
    const result = recommendHistoryAwareWorkout({
      catalogue: [...lower, custom],
      completions: [completion(custom.id)],
      preferences: new Map(),
      now: NOW,
    });
    assert.ok(result.shortlist.some((candidate) => candidate.id === custom.id));
    const directed = movementPattern === "push" || movementPattern === "pull";
    assert.deepEqual(result.feasibleCoverage, [
      "lower_body",
      "core",
      ...(directed ? [`upper_body_${movementPattern}`] : []),
    ]);
  }
});

void test('"neither" and null give no movement similarity', () => {
  const similarityTo = (movementPattern: CatalogueExercise["movementPattern"]) => {
    const completed = { ...customExercise(20), movementPattern };
    const unseen = { ...customExercise(21), movementPattern };
    const result = recommendHistoryAwareWorkout({
      catalogue: [completed, unseen],
      completions: [completion(completed.id)],
      preferences: new Map(),
      now: NOW,
    });
    return result.readyCandidates.find((candidate) => candidate.id === unseen.id)?.similarityScore;
  };
  assert.equal(similarityTo("neither"), similarityTo(null));
  assert.equal(similarityTo("neither"), 0.15);
  assert.equal(similarityTo("push"), 0.35);
});

void test("one custom exercise that is the only source of two coverages is selected once", () => {
  const custom: CatalogueExercise = {
    ...customExercise(20),
    muscles: [
      { code: "quads", name: "Quads", category: "lower_body", role: "primary", recoveryHours: 72 },
      { code: "abs", name: "Abs", category: "core", role: "primary", recoveryHours: 48 },
    ],
  };
  const result = recommendHistoryAwareWorkout({
    catalogue: [catalogue[0], catalogue[1], custom],
    completions: [completion(id(1))],
    preferences: new Map(),
    now: NOW,
  });
  assert.deepEqual(result.feasibleCoverage, ["lower_body", "core", "upper_body_push", "upper_body_pull"]);
  assert.deepEqual(result.shortlist.map((candidate) => candidate.id).sort(), [id(1), id(2), custom.id]);
});

void test("a history of only custom exercises offers them and presets", () => {
  const customs = [customExercise(20), customExercise(21), customExercise(22)];
  const result = recommendHistoryAwareWorkout({
    catalogue: [...catalogue, ...customs],
    completions: customs.map((custom) => completion(custom.id)),
    preferences: new Map(),
    now: NOW,
  });
  assert.equal(result.decision.kind, "normal");
  assert.equal(result.accountReadyCount, catalogue.length + customs.length);
  assert.ok(customs.every((custom) => result.shortlist.some((candidate) => candidate.id === custom.id)));
  assert.ok(result.shortlist.some((candidate) => !candidate.isCustom));
  assert.deepEqual([...result.neverCompletedIds].sort(), catalogue.map((preset) => preset.id).sort());
});

void test("a deleted exercise is never a candidate and still counts for recovery and familiarity", () => {
  const deleted: CatalogueExercise = { ...customExercise(20, "muscle-1"), isDeleted: true };
  const completed = recommendHistoryAwareWorkout({
    catalogue: [...catalogue, deleted],
    completions: [completion(deleted.id, 1)],
    preferences: new Map(),
    now: NOW,
  });
  assert.equal(
    completed.readyCandidates.some((candidate) => candidate.id === deleted.id || candidate.id === id(1)),
    false,
  );
  assert.equal(completed.accountReadyCount, catalogue.length - 1);
  assert.ok(completed.readyCandidates.every((candidate) => candidate.similarityScore > 0));
});

void test("a kept custom exercise is fixed context and adds its coverage", () => {
  const custom = customExercise(20);
  const result = recommendHistoryAwareWorkout({
    catalogue: [...catalogue, { ...custom, muscles: [{ ...custom.muscles[0], category: "core" }] }],
    completions: [completion(id(1))],
    preferences: new Map(),
    fixedExerciseIds: [custom.id],
    excludedExerciseIds: [],
    now: NOW,
  });
  assert.deepEqual(result.fixedCoverage, ["core"]);
  assert.equal(
    result.shortlist.some((candidate) => candidate.id === custom.id),
    false,
  );
});
