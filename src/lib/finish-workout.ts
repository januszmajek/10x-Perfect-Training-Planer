import { areDraftsEqual, createDraftFromCurrentPlan, type ManualWorkoutDraftItem } from "./manual-workout-builder.ts";
import { forgetPendingCompletion, writePendingCompletion } from "./pending-completion.ts";
import {
  classifyCompletionReconciliation,
  parseCompletionReconciliationResponse,
  PLANNED_WORKOUT_API_PATH,
  type CompletionReconciliationResponse,
} from "./planned-workout-client.ts";
import { PLANNED_WORKOUT_MUTATION_VERSION } from "./planned-workout-mutation.ts";
import type { CurrentPlannedWorkout, WorkoutErrorCode } from "./planned-workouts.ts";

/** The saved plan as far as this page knows it. */
export interface SavedPlan {
  id: string;
  revision: number;
  exercises: ManualWorkoutDraftItem[];
}

export type FinishErrorCode = Exclude<WorkoutErrorCode, "stale_plan"> | "network" | "unconfirmed";

export type FinishResult =
  | { kind: "completed" }
  /** The workout is no longer the planned one: it was completed, deleted, or replaced elsewhere. */
  | { kind: "gone" }
  /** The same workout was edited elsewhere. Nothing was recorded. */
  | { kind: "edited"; plan: CurrentPlannedWorkout }
  | { kind: "failed"; code: FinishErrorCode; requestId: string | null };

const ERROR_CODES: Record<WorkoutErrorCode, true> = {
  validation_failed: true,
  confirmation_required: true,
  stale_plan: true,
  unauthenticated: true,
  origin_rejected: true,
  persistence_failed: true,
};

interface Failure {
  code: WorkoutErrorCode;
  requestId: string | null;
}

async function readFailure(response: Response): Promise<Failure | null> {
  const value = (await response.json().catch(() => null)) as { code?: unknown; requestId?: unknown } | null;
  if (typeof value?.code !== "string" || !Object.hasOwn(ERROR_CODES, value.code)) return null;
  return {
    code: value.code as WorkoutErrorCode,
    requestId: typeof value.requestId === "string" ? value.requestId : null,
  };
}

export function toSavedPlan(plan: CurrentPlannedWorkout): SavedPlan {
  return { id: plan.id, revision: plan.revision, exercises: createDraftFromCurrentPlan(plan.exercises) };
}

async function readServerState(workoutId: string): Promise<CompletionReconciliationResponse | null> {
  try {
    const response = await fetch(`${PLANNED_WORKOUT_API_PATH}?expectedWorkoutId=${encodeURIComponent(workoutId)}`, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    });
    return response.ok ? (parseCompletionReconciliationResponse(await response.json()) ?? null) : null;
  } catch {
    return null;
  }
}

function send(method: "PUT" | "PATCH", plan: SavedPlan, exercises?: ManualWorkoutDraftItem[]): Promise<Response> {
  return fetch(PLANNED_WORKOUT_API_PATH, {
    method,
    // The request must survive when the phone is locked or the user leaves the page.
    keepalive: true,
    credentials: "same-origin",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      version: PLANNED_WORKOUT_MUTATION_VERSION,
      expectedWorkoutId: plan.id,
      expectedRevision: plan.revision,
      ...(exercises && { exercises }),
    }),
  });
}

/** Saves the plan with only the recorded exercises. Returns the saved plan, or the reason why there is none. */
async function savePlan(plan: SavedPlan, recorded: ManualWorkoutDraftItem[]): Promise<SavedPlan | FinishResult> {
  let failure: Failure | null = null;
  try {
    const response = await send("PUT", plan, recorded);
    if (response.ok) {
      const { revision } = (await response.json()) as { revision?: unknown };
      if (Number.isSafeInteger(revision)) return { ...plan, revision: revision as number, exercises: recorded };
    } else {
      failure = await readFailure(response);
    }
  } catch {
    // The answer was lost, so only the server knows if the plan was saved.
  }
  if (failure && failure.code !== "stale_plan") return { kind: "failed", ...failure, code: failure.code };

  const state = await readServerState(plan.id);
  if (!state) return { kind: "failed", code: "network", requestId: failure?.requestId ?? null };
  const latest = state.currentPlan;
  if (latest?.id !== plan.id) return { kind: "gone" };
  const saved = toSavedPlan(latest);
  // An earlier attempt of this device can have saved exactly this plan.
  if (areDraftsEqual(saved.exercises, recorded)) return saved;
  if (latest.revision === plan.revision) return { kind: "failed", code: "network", requestId: null };
  return { kind: "edited", plan: latest };
}

async function completePlan(plan: SavedPlan): Promise<FinishResult> {
  writePendingCompletion({ workoutId: plan.id, revision: plan.revision, sentAt: Date.now() });
  let failure: Failure | null = null;
  try {
    const response = await send("PATCH", plan);
    if (response.status === 204) return { kind: "completed" };
    failure = await readFailure(response);
  } catch {
    // The answer was lost. The server tells below how the completion ended.
  }
  if (failure && failure.code !== "stale_plan") {
    forgetPendingCompletion();
    return { kind: "failed", ...failure, code: failure.code };
  }

  const state = await readServerState(plan.id);
  const outcome = state && classifyCompletionReconciliation(state, plan.id, plan.revision);
  if (outcome === "completed") return { kind: "completed" };
  forgetPendingCompletion();
  if (state?.expectedWorkoutState === "absent") return { kind: "gone" };
  if (outcome === "changed") {
    return state?.currentPlan?.id === plan.id ? { kind: "edited", plan: state.currentPlan } : { kind: "gone" };
  }
  return { kind: "failed", code: outcome === "unchanged" ? "network" : "unconfirmed", requestId: null };
}

/**
 * Records a workout with only the exercises that were trained.
 *
 * The API completes a whole plan, so a plan with other exercises is saved first. `onPlanSaved` runs between the two
 * requests. The caller keeps that plan, so a second try after a failed completion does not save it again.
 */
export async function finishWorkout(
  plan: SavedPlan,
  recorded: ManualWorkoutDraftItem[],
  onPlanSaved: (plan: SavedPlan) => void,
): Promise<FinishResult> {
  if (areDraftsEqual(plan.exercises, recorded)) return completePlan(plan);
  const saved = await savePlan(plan, recorded);
  if ("kind" in saved) return saved;
  onPlanSaved(saved);
  return completePlan(saved);
}
