import assert from "node:assert/strict";
import test from "node:test";
import { buildAiWorkoutResponseSchema } from "./ai-workout-contract.ts";
import { buildColdStartWorkoutPrompt } from "./ai-workout-prompt.ts";
import {
  MAX_OPENROUTER_RESPONSE_BYTES,
  OPENROUTER_CHAT_COMPLETIONS_URL,
  OPENROUTER_REASONING_EFFORTS,
  parseOpenRouterReasoningEffort,
  requestOpenRouterWorkout,
  validateOpenRouterKey,
  type OpenRouterFetch,
  type OpenRouterRequest,
} from "./openrouter-client.ts";
import type { CatalogueExercise } from "./manual-workout-builder.ts";

const catalogue: CatalogueExercise[] = [
  {
    id: "00000000-0000-0000-0000-000000000001",
    name: "Bench Press",
    equipment: "barbell",
    movementPattern: "push",
    isCustom: false,
    isDeleted: false,
    muscles: [{ code: "chest", name: "Chest", category: "upper_body", role: "primary", recoveryHours: 48 }],
  },
];

function request(fetchImpl: OpenRouterFetch, timeoutMs?: number, reasoning: Partial<OpenRouterRequest> = {}) {
  const prompt = buildColdStartWorkoutPrompt(catalogue);
  assert.equal(prompt.ok, true);
  return requestOpenRouterWorkout(
    {
      apiKey: "test-key",
      model: "test/model",
      prompt: prompt.data,
      allowedExerciseIds: catalogue.map(({ id }) => id),
      requestedExerciseCount: { min: 3, max: 4 },
      ...reasoning,
    },
    fetchImpl,
    timeoutMs,
  );
}

function completion(content = '{"exercises":[]}'): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
}

void test("posts fixed-model non-streaming strict JSON-schema requests and returns only completion content", async () => {
  const calls: { input: RequestInfo | URL; init?: RequestInit }[] = [];
  const result = await request((input, init) => {
    calls.push({ input, init });
    return Promise.resolve(completion('{"exercises":[{"exerciseId":"e1","sets":3,"reps":10}]}'));
  });

  assert.deepEqual(result, {
    ok: true,
    data: { content: '{"exercises":[{"exerciseId":"00000000-0000-0000-0000-000000000001","sets":3,"reps":10}]}' },
  });
  const captured = calls[0];
  assert.equal(captured.input, OPENROUTER_CHAT_COMPLETIONS_URL);
  assert.equal(new Headers(captured.init?.headers).get("Authorization"), "Bearer test-key");
  assert.ok(captured.init?.signal instanceof AbortSignal);
  const requestBody = captured.init.body;
  if (typeof requestBody !== "string") throw new Error("expected JSON request body");
  const body = JSON.parse(requestBody) as {
    model?: unknown;
    stream?: unknown;
    provider?: unknown;
    response_format?: unknown;
  };
  assert.equal(body.model, "test/model");
  assert.equal(body.stream, false);
  assert.deepEqual(body.provider, { require_parameters: true });
  assert.deepEqual(body.response_format, {
    type: "json_schema",
    json_schema: {
      name: "ai_workout_proposal",
      strict: true,
      schema: buildAiWorkoutResponseSchema(["e1"], { min: 3, max: 4 }),
    },
  });
  // The model gets and returns short aliases. The caller gets the UUIDs back (see the result above).
  assert.doesNotMatch(requestBody, /[0-9a-f]{8}-[0-9a-f]{4}-/);
});

void test("maps provider status and safe transport failures without exposing provider bodies", async () => {
  assert.deepEqual(await request(() => Promise.resolve(new Response("secret", { status: 401 }))), {
    ok: false,
    code: "invalid_credential",
  });
  assert.deepEqual(await request(() => Promise.resolve(new Response("secret", { status: 429 }))), {
    ok: false,
    code: "rate_limited",
  });
  assert.deepEqual(await request(() => Promise.resolve(new Response("secret", { status: 503 }))), {
    ok: false,
    code: "provider_unavailable",
  });
  assert.deepEqual(await request(() => Promise.reject(new Error("network secret"))), {
    ok: false,
    code: "network_failure",
  });
  assert.deepEqual(await request(() => Promise.reject(Object.assign(new Error("aborted"), { name: "AbortError" }))), {
    ok: false,
    code: "timeout",
  });
});

void test("times out an OpenRouter request that never settles", async () => {
  const result = await request(
    (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      }),
    1,
  );

  assert.deepEqual(result, { ok: false, code: "timeout" });
});

void test("only treats an OpenRouter 401 as a conclusively rejected key", async () => {
  const rejected = await validateOpenRouterKey("test-key", "test/model", () =>
    Promise.resolve(new Response(null, { status: 401 })),
  );
  const unavailable = await validateOpenRouterKey("test-key", "test/model", () =>
    Promise.resolve(new Response(null, { status: 403 })),
  );

  assert.deepEqual(rejected, { ok: false, code: "rejected" });
  assert.deepEqual(unavailable, { ok: false, code: "retry" });
});

void test("rejects oversized, malformed, and structurally invalid provider completions", async () => {
  assert.deepEqual(
    await request(() =>
      Promise.resolve(new Response("{}", { headers: { "Content-Length": String(MAX_OPENROUTER_RESPONSE_BYTES + 1) } })),
    ),
    { ok: false, code: "response_too_large" },
  );
  assert.deepEqual(await request(() => Promise.resolve(new Response("not-json"))), {
    ok: false,
    code: "malformed_response",
  });
  assert.deepEqual(await request(() => Promise.resolve(new Response(JSON.stringify({ choices: [] })))), {
    ok: false,
    code: "invalid_completion",
  });
});

function bodyText(init?: RequestInit): string {
  if (typeof init?.body !== "string") throw new Error("expected JSON request body");
  return init.body;
}

function providerError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: { code: status, message } }), { status });
}

const NO_ENDPOINTS = "No endpoints found that can handle the requested parameters.";
const REASONING_MANDATORY = "Reasoning is mandatory for this endpoint and cannot be disabled.";

/** Sends one workout request with an effort and returns the bodies, the notices and the result. */
async function requestWithEffort(
  responses: (() => Response)[],
  reasoningEffort: OpenRouterRequest["reasoningEffort"] = "low",
) {
  const bodies: string[] = [];
  let notices = 0;
  const result = await request(
    (_input, init) => {
      bodies.push(bodyText(init));
      const next = responses[bodies.length - 1];
      return Promise.resolve(next());
    },
    undefined,
    { reasoningEffort, onReasoningEffortRejected: () => notices++ },
  );
  return { bodies, notices, result };
}

/** The exact body before the setting existed. Do not build it from the client code. */
function bodyWithoutSetting(): string {
  const prompt = buildColdStartWorkoutPrompt(catalogue);
  if (!prompt.ok) throw new Error("expected a prompt");
  const schema = buildAiWorkoutResponseSchema(["e1"], { min: 3, max: 4 });
  // The request carries a short alias in place of the exercise ID.
  const user = prompt.data.user.replaceAll("00000000-0000-0000-0000-000000000001", "e1");
  return (
    `{"model":"test/model","stream":false,"messages":[{"role":"system","content":${JSON.stringify(prompt.data.system)}},` +
    `{"role":"user","content":${JSON.stringify(user)}}],"response_format":{"type":"json_schema",` +
    `"json_schema":{"name":"ai_workout_proposal","strict":true,"schema":${JSON.stringify(schema)}}},` +
    `"provider":{"require_parameters":true}}`
  );
}

void test("keeps the request byte-identical without a reasoning effort", async () => {
  for (const reasoning of [{}, { reasoningEffort: parseOpenRouterReasoningEffort("not-a-level").effort }]) {
    let body = "";
    await request(
      (_input, init) => {
        body = bodyText(init);
        return Promise.resolve(completion());
      },
      undefined,
      reasoning,
    );
    assert.equal(body, bodyWithoutSetting());
  }
});

void test("adds only the reasoning field and asks for no reasoning text when an effort is set", async () => {
  for (const effort of OPENROUTER_REASONING_EFFORTS) {
    const { bodies, notices } = await requestWithEffort([completion], effort);
    assert.deepEqual(bodies, [
      `${bodyWithoutSetting().slice(0, -1)},"reasoning":{"effort":"${effort}","exclude":true}}`,
    ]);
    assert.equal(notices, 0);
  }
});

void test("parses the reasoning effort setting", () => {
  for (const unset of [undefined, "", "  "]) {
    assert.deepEqual(parseOpenRouterReasoningEffort(unset), { ok: true, effort: undefined });
  }
  assert.deepEqual(parseOpenRouterReasoningEffort(" Low\n"), { ok: true, effort: "low" });
  for (const invalid of ["off", "lowest", "0", "persistent"]) {
    assert.deepEqual(parseOpenRouterReasoningEffort(invalid), { ok: false, effort: undefined });
  }
});

void test("retries once without the setting when OpenRouter rejects it before generation", async () => {
  for (const [status, message] of [
    [404, NO_ENDPOINTS],
    [400, REASONING_MANDATORY],
  ] as const) {
    const { bodies, notices, result } = await requestWithEffort([() => providerError(status, message), completion]);
    assert.equal(bodies.length, 2);
    assert.equal(bodies[1], bodyWithoutSetting());
    assert.equal(notices, 1);
    assert.deepEqual(result, { ok: true, data: { content: '{"exercises":[]}' } });
  }
});

void test("does not retry more than once or after any other failure", async () => {
  const twice = await requestWithEffort([
    () => providerError(404, NO_ENDPOINTS),
    () => providerError(404, NO_ENDPOINTS),
  ]);
  assert.equal(twice.bodies.length, 2);
  assert.deepEqual(twice.result, { ok: false, code: "provider_unavailable" });

  for (const [response, code] of [
    [() => providerError(404, "No allowed providers are available for the selected model."), "provider_unavailable"],
    [() => providerError(400, "Invalid request"), "provider_unavailable"],
    [() => providerError(400, NO_ENDPOINTS), "provider_unavailable"],
    [() => providerError(503, NO_ENDPOINTS), "provider_unavailable"],
    [() => providerError(429, NO_ENDPOINTS), "rate_limited"],
    [() => new Response("not-json", { status: 404 }), "provider_unavailable"],
    [() => new Response("null", { status: 404 }), "provider_unavailable"],
    [() => new Response("not-json"), "malformed_response"],
  ] as const) {
    const { bodies, notices, result } = await requestWithEffort([response]);
    assert.equal(bodies.length, 1);
    assert.equal(notices, 0);
    assert.deepEqual(result, { ok: false, code });
  }

  const withoutSetting: string[] = [];
  await request((_input, init) => {
    withoutSetting.push(bodyText(init));
    return Promise.resolve(providerError(404, NO_ENDPOINTS));
  });
  assert.equal(withoutSetting.length, 1);
});

void test("both attempts share one timeout", async () => {
  let calls = 0;
  const result = await request(
    (_input, init) => {
      calls += 1;
      if (calls === 1) return Promise.resolve(providerError(404, NO_ENDPOINTS));
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      });
    },
    20,
    { reasoningEffort: "low" },
  );
  assert.equal(calls, 2);
  assert.deepEqual(result, { ok: false, code: "timeout" });
});
