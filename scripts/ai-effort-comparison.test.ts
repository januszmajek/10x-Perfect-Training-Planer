import assert from "node:assert/strict";
import test from "node:test";
import type { CatalogueExercise } from "../src/lib/manual-workout-builder.ts";
import { buildScenarios, loadSeededCatalogue, runProposal, summarize } from "./ai-effort-comparison.ts";

const catalogue = loadSeededCatalogue();
const names = new Map(catalogue.map(({ id, name }) => [id, name]));
const SECRET = "test-key-that-must-not-leak";

interface SentBody {
  reasoning?: { effort: string };
  messages: { content: string }[];
}

/** Answers with a valid workout from the exercises in the prompt. */
function fakeProvider(sent: SentBody[]) {
  return (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(init?.body as string) as SentBody;
    sent.push(body);
    const user = body.messages[1].content;
    const context = JSON.parse(user.slice(user.indexOf(": ") + 2)) as
      | CatalogueExercise[]
      | { shortlist: CatalogueExercise[] };
    const offered = Array.isArray(context) ? context : context.shortlist;
    const primary = (category: string) => (exercise: CatalogueExercise) =>
      exercise.muscles.some((muscle) => muscle.role === "primary" && muscle.category === category);
    const ids = new Set(
      [
        offered.find(primary("lower_body")),
        offered.find(primary("core")),
        offered.find(({ movementPattern }) => movementPattern === "push"),
        offered.find(({ movementPattern }) => movementPattern === "pull"),
        ...offered,
      ].flatMap((exercise) => (exercise ? [exercise.id] : [])),
    );
    const exercises = [...ids].slice(0, 5).map((exerciseId) => ({ exerciseId, sets: 3, reps: 10 }));
    return Promise.resolve(
      Response.json({
        provider: "Fake\u001b[31m",
        choices: [{ message: { content: JSON.stringify({ exercises }) } }],
        usage: { cost: 0.001, completion_tokens_details: { reasoning_tokens: body.reasoning ? 600 : 4000 } },
      }),
    );
  };
}

void test("the seeded catalogue has every exercise with its muscles", () => {
  assert.equal(catalogue.length, 58);
  assert.ok(catalogue.every(({ muscles }) => muscles.some(({ role }) => role === "primary")));
  assert.equal(catalogue.filter(({ movementPattern }) => movementPattern !== null).length, 17);
});

void test("both efforts use the real request and the app rules", async () => {
  const sent: SentBody[] = [];
  const scenarios = buildScenarios(catalogue, 10);
  assert.equal(scenarios.filter(({ label }) => label === "user without history").length, 2);
  const request = { apiKey: SECRET, model: "fake/model", names, fetchImpl: fakeProvider(sent) };
  const base = [];
  const lower = [];
  for (const scenario of scenarios) {
    base.push(await runProposal({ ...request, scenario }));
    lower.push(await runProposal({ ...request, scenario, effort: "low" }));
  }
  assert.deepEqual(
    [...base, ...lower].map(({ outcome }) => outcome),
    Array(20).fill("ok"),
  );
  assert.deepEqual(
    sent.map(({ reasoning }) => reasoning?.effort),
    scenarios.flatMap(() => [undefined, "low"]),
  );
  assert.equal(summarize(base).medianReasoningTokens, 4000);
  assert.equal(summarize(lower).medianReasoningTokens, 600);
  assert.equal(base[0].provider, "Fake31m");
  assert.ok(!JSON.stringify([base, lower]).includes(SECRET));
});

void test("failures are counted and never contain the key", async () => {
  const [scenario] = buildScenarios(catalogue, 1);
  const request = { apiKey: SECRET, model: "fake/model", names, scenario };
  const results = [
    await runProposal({
      ...request,
      fetchImpl: () => Promise.resolve(Response.json({ choices: [{ message: { content: "{}" } }] })),
    }),
    await runProposal({ ...request, fetchImpl: () => Promise.resolve(new Response(SECRET, { status: 401 })) }),
    await runProposal({
      ...request,
      timeoutMs: 10,
      fetchImpl: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    }),
  ];
  assert.deepEqual(
    results.map(({ outcome }) => outcome),
    ["invalid_output", "invalid_credential", "timeout"],
  );
  assert.equal(summarize(results).appFailures, 3);
  assert.equal(summarize([{ ...results[0], outcome: "ok", ms: 46_000 }]).appFailures, 1);
  assert.ok(!JSON.stringify(results).includes(SECRET));
});
