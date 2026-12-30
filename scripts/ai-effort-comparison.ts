import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  parseAiWorkoutProposalJson,
  parseHistoryAwareAiWorkoutProposalJson,
  type AiWorkoutProposalResult,
} from "../src/lib/ai-workout-contract.ts";
import {
  buildColdStartWorkoutPrompt,
  buildHistoryAwareWorkoutPrompt,
  type AiWorkoutPrompt,
} from "../src/lib/ai-workout-prompt.ts";
import { recommendHistoryAwareWorkout } from "../src/lib/ai-workout-recommender.ts";
import type { ExerciseCompletionProfileEntry } from "../src/lib/history-aware-ai-profile.ts";
import type { CatalogueExercise, CatalogueMuscleTag } from "../src/lib/manual-workout-builder.ts";
import {
  OPENROUTER_WORKOUT_TIMEOUT_MS,
  requestOpenRouterWorkout,
  type OpenRouterFailureCode,
  type OpenRouterFetch,
  type OpenRouterReasoningEffort,
} from "../src/lib/openrouter-client.ts";

const HOUR_MS = 3_600_000;
const MIGRATIONS = new URL("../supabase/migrations/", import.meta.url);
const SCHEMA_FILE = "20260820090000_create_exercise_catalogue.sql";
const SEED_FILE = "20260820090100_seed_exercise_catalogue.sql";
const MOVEMENT_FILE = "20260905110000_add_exercise_movement_pattern.sql";

/** Longer than the limit of the app, to see how long an answer takes when the app would stop. */
export const COMPARISON_TIMEOUT_MS = 180_000;

const quotedValues = (list: string) => [...list.matchAll(/'([^']+)'/g)].map((match) => match[1]);

/** Reads the exercise catalogue from the migration files, so the comparison needs no database. */
export function loadSeededCatalogue(): CatalogueExercise[] {
  const [schema, seed, movement] = [SCHEMA_FILE, SEED_FILE, MOVEMENT_FILE].map((file) =>
    readFileSync(new URL(file, MIGRATIONS), "utf8"),
  );
  const muscles = new Map(
    [...schema.matchAll(/\('([a-z_]+)', '([^']+)', '([a-z_]+)', (\d+)\)/g)].map(([, code, name, category, hours]) => [
      code,
      { code, name, category: category as CatalogueMuscleTag["category"], recoveryHours: Number(hours) },
    ]),
  );
  const patterns = new Map(
    [...movement.matchAll(/set movement_pattern = '(push|pull)'\s*where slug in \(([^)]*)\)/g)].flatMap(
      ([, pattern, slugs]) => quotedValues(slugs).map((slug) => [slug, pattern as "push" | "pull"] as const),
    ),
  );
  const tags = (list: string, role: CatalogueMuscleTag["role"]) =>
    quotedValues(list).map((code): CatalogueMuscleTag => {
      const muscle = muscles.get(code);
      if (!muscle) throw new Error("The seed migration has an unknown muscle group.");
      return { ...muscle, role };
    });
  const rows = [
    ...seed.matchAll(
      /\(\s*'([a-z0-9-]+)',\s*'((?:[^']|'')+)',\s*'([a-z_]+)'::public\.equipment_type,\s*array\[([^\]]*)\](?:::text\[\])?,\s*array\[([^\]]*)\]/g,
    ),
  ];
  if (rows.length === 0 || rows.length !== seed.split("::public.equipment_type").length - 1)
    throw new Error("The format of the seed migration changed.");
  return rows.map(([, slug, name, equipment, primary, secondary]) => ({
    id: randomUUID(),
    name: name.replaceAll("''", "'"),
    equipment: equipment as CatalogueExercise["equipment"],
    movementPattern: patterns.get(slug) ?? null,
    isCustom: false,
    isDeleted: false,
    muscles: [...tags(primary, "primary"), ...tags(secondary, "secondary")],
  }));
}

export interface ComparisonScenario {
  label: string;
  prompt: AiWorkoutPrompt;
  allowedExerciseIds: string[];
  requestedExerciseCount: { min: number; max: number };
  parse: (content: string) => AiWorkoutProposalResult;
}

/** A small random generator with a seed, so each run uses the same invented histories. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function inventCompletions(
  catalogue: readonly CatalogueExercise[],
  random: () => number,
  now: Date,
): ExerciseCompletionProfileEntry[] {
  const entries = new Map<string, ExerciseCompletionProfileEntry>();
  const workouts = 3 + Math.floor(random() * 10);
  // From the oldest workout to the newest one. The newest one is 20 to 44 hours old.
  for (let index = workouts - 1; index >= 0; index -= 1) {
    const completedAt = new Date(now.getTime() - (20 + random() * 24 + index * 56) * HOUR_MS).toISOString();
    for (let pick = 0; pick < 5; pick += 1) {
      const { id } = catalogue[Math.floor(random() * catalogue.length)];
      entries.set(id, {
        exerciseId: id,
        completedCount: (entries.get(id)?.completedCount ?? 0) + 1,
        lastCompletedAt: completedAt,
        inLastCompletedWorkout: index === 0,
      });
    }
  }
  return [...entries.values()];
}

/** One in five scenarios is a user without history. The others have an invented history of 3 to 12 workouts. */
export function buildScenarios(
  catalogue: readonly CatalogueExercise[],
  count: number,
  now = new Date(),
): ComparisonScenario[] {
  const scenarios: ComparisonScenario[] = [];
  for (let seed = 1; scenarios.length < count && seed <= count * 50; seed += 1) {
    if (scenarios.length % 5 === 4) {
      const prompt = buildColdStartWorkoutPrompt(catalogue);
      if (!prompt.ok) throw new Error("The catalogue is too large for the prompt.");
      scenarios.push({
        label: "user without history",
        prompt: prompt.data,
        allowedExerciseIds: catalogue.map(({ id }) => id),
        requestedExerciseCount: { min: 5, max: 7 },
        parse: (content) => parseAiWorkoutProposalJson(content, catalogue),
      });
      continue;
    }
    const recommendation = recommendHistoryAwareWorkout({
      catalogue,
      completions: inventCompletions(catalogue, seededRandom(seed), now),
      preferences: new Map(),
      now,
    });
    if (recommendation.decision.kind !== "normal") continue;
    const { requestedExerciseCount } = recommendation.decision;
    const prompt = buildHistoryAwareWorkoutPrompt(recommendation, requestedExerciseCount);
    if (!prompt.ok) throw new Error("The shortlist is too large for the prompt.");
    const { shortlist, feasibleCoverage } = recommendation;
    scenarios.push({
      label: "user with history",
      prompt: prompt.data,
      allowedExerciseIds: shortlist.map(({ id }) => id),
      requestedExerciseCount,
      parse: (content) =>
        parseHistoryAwareAiWorkoutProposalJson(content, { shortlist, feasibleCoverage, requestedExerciseCount }),
    });
  }
  if (scenarios.length < count) throw new Error("Not enough invented histories give a normal proposal.");
  return scenarios;
}

export interface ComparisonResult {
  outcome: "ok" | "invalid_output" | OpenRouterFailureCode;
  ms: number;
  /** The exercises in plain words. Empty when the app would reject the answer. */
  exercises: string[];
  provider: string | null;
  reasoningTokens: number | null;
  cost: number | null;
  settingRejected: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const numberOrNull = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

function readUsage(body: string): Pick<ComparisonResult, "provider" | "reasoningTokens" | "cost"> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    parsed = null;
  }
  const root = isRecord(parsed) ? parsed : {};
  const usage = isRecord(root.usage) ? root.usage : {};
  const details = isRecord(usage.completion_tokens_details) ? usage.completion_tokens_details : {};
  return {
    // Only plain characters, because this text goes to a terminal.
    provider: typeof root.provider === "string" ? root.provider.replace(/[^\w .()/-]/g, "").slice(0, 40) : null,
    reasoningTokens: numberOrNull(details.reasoning_tokens),
    cost: numberOrNull(usage.cost),
  };
}

export async function runProposal(input: {
  apiKey: string;
  model: string;
  scenario: ComparisonScenario;
  names: ReadonlyMap<string, string>;
  effort?: OpenRouterReasoningEffort;
  fetchImpl?: OpenRouterFetch;
  timeoutMs?: number;
}): Promise<ComparisonResult> {
  const { scenario, fetchImpl = fetch } = input;
  let usage: ReturnType<typeof readUsage> = { provider: null, reasoningTokens: null, cost: null };
  let settingRejected = false;
  const startedAt = performance.now();
  const response = await requestOpenRouterWorkout(
    {
      apiKey: input.apiKey,
      model: input.model,
      prompt: scenario.prompt,
      allowedExerciseIds: scenario.allowedExerciseIds,
      requestedExerciseCount: scenario.requestedExerciseCount,
      reasoningEffort: input.effort,
      onReasoningEffortRejected: () => {
        settingRejected = true;
      },
    },
    async (url, init) => {
      const providerResponse = await fetchImpl(url, init);
      usage = readUsage(await providerResponse.clone().text());
      return providerResponse;
    },
    input.timeoutMs ?? COMPARISON_TIMEOUT_MS,
  );
  const common = { ms: performance.now() - startedAt, ...usage, settingRejected };
  if (!response.ok) return { ...common, outcome: response.code, exercises: [] };
  const proposal = scenario.parse(response.data.content);
  if (!proposal.ok) return { ...common, outcome: "invalid_output", exercises: [] };
  return {
    ...common,
    outcome: "ok",
    exercises: proposal.data.exercises.map(
      ({ exerciseId, sets, reps }) => `${input.names.get(exerciseId) ?? "?"} ${sets}x${reps}`,
    ),
  };
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function summarize(results: readonly ComparisonResult[]) {
  const answered = results.filter(({ outcome }) => outcome === "ok" || outcome === "invalid_output");
  const isTooSlow = ({ ms }: ComparisonResult) => ms > OPENROUTER_WORKOUT_TIMEOUT_MS;
  return {
    proposals: results.length,
    /** What a user of the app sees today: too slow for the limit, a rejected answer, or a provider error. */
    appFailures: results.filter((result) => result.outcome !== "ok" || isTooSlow(result)).length,
    tooSlow: results.filter(isTooSlow).length,
    invalidAnswers: results.filter(({ outcome }) => outcome === "invalid_output").length,
    medianMs: median(answered.map(({ ms }) => ms)),
    slowestMs: results.length > 0 ? Math.max(...results.map(({ ms }) => ms)) : null,
    medianReasoningTokens: median(
      results.flatMap(({ reasoningTokens }) => (reasoningTokens === null ? [] : [reasoningTokens])),
    ),
    cost: results.reduce((total, result) => total + (result.cost ?? 0), 0),
    unknownCosts: results.filter(({ cost }) => cost === null).length,
  };
}
