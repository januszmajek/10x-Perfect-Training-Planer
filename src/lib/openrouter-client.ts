import { aliasExerciseIds } from "./ai-exercise-aliases.ts";
import { buildAiWorkoutResponseSchema } from "./ai-workout-contract.ts";
import type { AiWorkoutPrompt } from "./ai-workout-prompt.ts";

export const OPENROUTER_CHAT_COMPLETIONS_URL = "https://openrouter.ai/api/v1/chat/completions";
export const MAX_OPENROUTER_RESPONSE_BYTES = 128 * 1024;
const OPENROUTER_KEY_VALIDATION_TIMEOUT_MS = 5_000;
export const OPENROUTER_WORKOUT_TIMEOUT_MS = 45_000;

/** Effort values that the OpenRouter `reasoning.effort` parameter accepts. */
export const OPENROUTER_REASONING_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type OpenRouterReasoningEffort = (typeof OPENROUTER_REASONING_EFFORTS)[number];
export type OpenRouterReasoningSetting =
  | { ok: true; effort: OpenRouterReasoningEffort | undefined }
  | { ok: false; effort: undefined };

/** An empty setting means "not set". An unknown value is reported as not ok and must act like "not set". */
export function parseOpenRouterReasoningEffort(value: string | undefined): OpenRouterReasoningSetting {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return { ok: true, effort: undefined };
  const effort = OPENROUTER_REASONING_EFFORTS.find((candidate) => candidate === normalized);
  return effort ? { ok: true, effort } : { ok: false, effort: undefined };
}

export type OpenRouterFailureCode =
  | "invalid_credential"
  | "rate_limited"
  | "timeout"
  | "provider_unavailable"
  | "network_failure"
  | "response_too_large"
  | "malformed_response"
  | "invalid_completion";

export type OpenRouterResult = { ok: true; data: { content: string } } | { ok: false; code: OpenRouterFailureCode };
export type OpenRouterKeyValidationResult = { ok: true } | { ok: false; code: "rejected" | "retry" };

export interface OpenRouterRequest {
  apiKey: string;
  model: string;
  prompt: AiWorkoutPrompt;
  allowedExerciseIds: readonly string[];
  requestedExerciseCount: { min: number; max: number };
  /** Optional server setting. Without it the request has no `reasoning` field. */
  reasoningEffort?: OpenRouterReasoningEffort;
  /** Called when the model rejects the effort and the request is sent once more without it. */
  onReasoningEffortRejected?: () => void;
}

export type OpenRouterFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export async function validateOpenRouterKey(
  apiKey: string,
  model: string | undefined,
  fetchImpl: OpenRouterFetch = fetch,
): Promise<OpenRouterKeyValidationResult> {
  if (!model) return { ok: false, code: "retry" };

  const abortController = new AbortController();
  const timeout = setTimeout(() => {
    abortController.abort();
  }, OPENROUTER_KEY_VALIDATION_TIMEOUT_MS);

  try {
    const response = await fetchImpl(OPENROUTER_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        max_tokens: 1,
        messages: [{ role: "user", content: "Reply with 1." }],
      }),
      signal: abortController.signal,
    });

    if (response.ok) return { ok: true };
    // OpenRouter uses 403 for account, workspace, model, and policy restrictions as
    // well as authorization failures. Only 401 conclusively identifies a bad key.
    if (response.status === 401) return { ok: false, code: "rejected" };
    return { ok: false, code: "retry" };
  } catch {
    return { ok: false, code: "retry" };
  } finally {
    clearTimeout(timeout);
  }
}

function mapStatus(status: number): OpenRouterFailureCode {
  if (status === 401 || status === 403) return "invalid_credential";
  if (status === 429) return "rate_limited";
  return "provider_unavailable";
}

/**
 * OpenRouter rejects these requests during validation or routing, before a provider starts to generate:
 * - 404: no endpoint of the model supports every parameter (`provider.require_parameters` is true).
 * - 400: the model always reasons, so effort "none" is not allowed.
 */
async function isReasoningEffortRejection(response: Response): Promise<boolean> {
  const expected =
    response.status === 404
      ? "No endpoints found that can handle the requested parameters"
      : response.status === 400
        ? "Reasoning is mandatory for this endpoint and cannot be disabled"
        : null;
  if (!expected) return false;
  const body = await readBoundedResponse(response);
  if (!body.ok) return false;
  try {
    const { error } = JSON.parse(body.data) as { error?: { message?: unknown } };
    return typeof error?.message === "string" && error.message.startsWith(expected);
  } catch {
    return false;
  }
}

function isCompletion(value: unknown): value is { choices: [{ message: { content: string } }] } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const choices = (value as Record<string, unknown>).choices;
  if (!Array.isArray(choices) || choices.length !== 1) return false;
  const message = choices[0] && typeof choices[0] === "object" ? (choices[0] as Record<string, unknown>).message : null;
  return (
    typeof message === "object" && message !== null && typeof (message as Record<string, unknown>).content === "string"
  );
}

async function readBoundedResponse(response: Response): Promise<{ ok: true; data: string } | { ok: false }> {
  const declaredLength = response.headers.get("Content-Length");
  if (
    declaredLength !== null &&
    (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_OPENROUTER_RESPONSE_BYTES)
  ) {
    return { ok: false };
  }

  const content = await response.text();
  return new TextEncoder().encode(content).byteLength <= MAX_OPENROUTER_RESPONSE_BYTES
    ? { ok: true, data: content }
    : { ok: false };
}

export async function requestOpenRouterWorkout(
  request: OpenRouterRequest,
  fetchImpl: OpenRouterFetch = fetch,
  timeoutMs = OPENROUTER_WORKOUT_TIMEOUT_MS,
): Promise<OpenRouterResult> {
  const abortController = new AbortController();
  const timeout = setTimeout(() => {
    abortController.abort();
  }, timeoutMs);

  try {
    const aliases = aliasExerciseIds(request.prompt.user, request.allowedExerciseIds);
    const responseSchema = buildAiWorkoutResponseSchema(aliases.allowedExerciseIds, request.requestedExerciseCount);
    const send = (reasoningEffort?: OpenRouterReasoningEffort) =>
      fetchImpl(OPENROUTER_CHAT_COMPLETIONS_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${request.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: request.model,
          stream: false,
          messages: [
            { role: "system", content: request.prompt.system },
            { role: "user", content: aliases.user },
          ],
          response_format: {
            type: "json_schema",
            json_schema: { name: "ai_workout_proposal", strict: true, schema: responseSchema },
          },
          provider: { require_parameters: true },
          ...(reasoningEffort ? { reasoning: { effort: reasoningEffort, exclude: true } } : {}),
        }),
        signal: abortController.signal,
      });

    let response = await send(request.reasoningEffort);
    // Both attempts share one timeout. The second one is the normal request without the setting.
    if (request.reasoningEffort && (await isReasoningEffortRejection(response))) {
      request.onReasoningEffortRejected?.();
      response = await send();
    }

    if (!response.ok) return { ok: false, code: mapStatus(response.status) };
    const body = await readBoundedResponse(response);
    if (!body.ok) return { ok: false, code: "response_too_large" };

    let parsed: unknown;
    try {
      parsed = JSON.parse(body.data);
    } catch {
      return { ok: false, code: "malformed_response" };
    }
    if (!isCompletion(parsed)) return { ok: false, code: "invalid_completion" };
    return { ok: true, data: { content: aliases.restore(parsed.choices[0].message.content) } };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, code: "timeout" };
    }
    return { ok: false, code: "network_failure" };
  } finally {
    clearTimeout(timeout);
  }
}
