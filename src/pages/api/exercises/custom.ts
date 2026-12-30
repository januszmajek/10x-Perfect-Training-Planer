import type { APIRoute } from "astro";
import { createCustomExercise, parseCustomExerciseRequest } from "@/lib/custom-exercises";
import {
  failureResponse,
  parseJsonBody,
  requireAuthenticatedLocals,
  requireSameOrigin,
  successJson,
} from "@/lib/workout-api";

export const prerender = false;

export const POST: APIRoute = async (context) => {
  const requestId = crypto.randomUUID();
  const operation = "create_custom_exercise" as const;
  const originFailure = requireSameOrigin(context, requestId, operation);
  if (originFailure) return originFailure;

  const parsedBody = await parseJsonBody(context, requestId, operation);
  if (!parsedBody.ok) return parsedBody.response;
  const authFailure = requireAuthenticatedLocals(context, requestId, operation);
  if (authFailure) return authFailure;
  const { supabase, user } = context.locals;
  if (!supabase || !user)
    return failureResponse(requestId, operation, "unauthenticated", "request", "AUTH_LOCALS_MISSING");

  const validation = parseCustomExerciseRequest(parsedBody.value);
  if (!validation.valid)
    return failureResponse(requestId, operation, "validation_failed", "validation", "INVALID_SCHEMA");

  const result = await createCustomExercise(supabase, user.id, validation.value);
  if (!result.ok) {
    return failureResponse(requestId, operation, result.code, result.internal.layer, result.internal.technicalCode);
  }

  return successJson(requestId, { exercise: result.data }, 201);
};
