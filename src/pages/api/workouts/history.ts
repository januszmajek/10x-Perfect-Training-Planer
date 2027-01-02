import type { APIRoute } from "astro";
import { localizeHistoryPage } from "@/lib/exercise-names";
import { parseWorkoutHistorySearchParams } from "@/lib/workout-history-client";
import { failureResponse, requireAuthenticatedLocals, successJson } from "@/lib/workout-api";
import { loadHistoryWithMuscleOptions } from "@/lib/workout-history";

export const GET: APIRoute = async (context) => {
  const requestId = crypto.randomUUID();
  const operation = "get_completed_history" as const;
  const authFailure = requireAuthenticatedLocals(context, requestId, operation);
  if (authFailure) return authFailure;

  const { supabase, user } = context.locals;
  if (!supabase || !user) {
    return failureResponse(requestId, operation, "unauthenticated", "request", "AUTH_LOCALS_MISSING");
  }

  const { options: optionsResult, history } = await loadHistoryWithMuscleOptions(
    supabase,
    user.id,
    context.url.searchParams,
    true,
  );
  if (!optionsResult.ok) {
    return failureResponse(
      requestId,
      operation,
      optionsResult.code,
      optionsResult.internal.layer,
      optionsResult.internal.technicalCode,
    );
  }

  const parsed = parseWorkoutHistorySearchParams(
    context.url.searchParams,
    new Set(optionsResult.data.map((option) => option.code)),
  );
  if (!parsed.valid || !history) {
    return failureResponse(requestId, operation, "validation_failed", "validation", "INVALID_HISTORY_QUERY");
  }

  const historyResult = await history;
  if (!historyResult.ok) {
    return failureResponse(
      requestId,
      operation,
      historyResult.code,
      historyResult.internal.layer,
      historyResult.internal.technicalCode,
    );
  }

  return successJson(requestId, localizeHistoryPage(historyResult.data, context.locals.locale));
};
