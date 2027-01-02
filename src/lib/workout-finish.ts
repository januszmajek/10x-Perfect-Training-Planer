import { areDraftsEqual, createDraftFromCurrentPlan, type ManualWorkoutDraftItem } from "./manual-workout-builder.ts";
import { parseCurrentPlanResponse, PLANNED_WORKOUT_API_PATH } from "./planned-workout-client.ts";
import { PLANNED_WORKOUT_MUTATION_VERSION } from "./planned-workout-mutation.ts";
import type { WorkoutErrorCode } from "./planned-workouts.ts";

export type FinishSaveError = WorkoutErrorCode | "network";

const ERROR_CODES: readonly WorkoutErrorCode[] = [
  "validation_failed",
  "confirmation_required",
  "stale_plan",
  "unauthenticated",
  "origin_rejected",
  "persistence_failed",
];

export type FinishSaveResult =
  | { kind: "saved"; revision: number }
  /** Another device changed or removed the plan. */
  | { kind: "changed" }
  | { kind: "failed"; code: FinishSaveError; requestId: string | null };

export interface FinishSaveRequest {
  workoutId: string;
  revision: number;
  items: ManualWorkoutDraftItem[];
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await response.json();
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The answer can be lost after the server saved. Then the plan on the server already has these exercises. */
async function checkSavedPlan({ workoutId, revision, items }: FinishSaveRequest): Promise<FinishSaveResult> {
  const failed: FinishSaveResult = { kind: "failed", code: "network", requestId: null };
  try {
    const response = await fetch(PLANNED_WORKOUT_API_PATH, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    });
    if (!response.ok) return failed;
    const plan = parseCurrentPlanResponse(await response.json());
    if (plan === undefined) return failed;
    if (plan?.id !== workoutId) return { kind: "changed" };
    if (areDraftsEqual(createDraftFromCurrentPlan(plan.exercises), items)) {
      return { kind: "saved", revision: plan.revision };
    }
    return plan.revision === revision ? failed : { kind: "changed" };
  } catch {
    return failed;
  }
}

/**
 * The first half of a finish: saves the plan with only the exercises that go into history. The completion of this new
 * revision is the second half. A failure between the two leaves a shorter plan that can still be completed.
 */
export async function saveRecordedPlan(request: FinishSaveRequest): Promise<FinishSaveResult> {
  let response: Response;
  try {
    response = await fetch(PLANNED_WORKOUT_API_PATH, {
      method: "PUT",
      keepalive: true,
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        version: PLANNED_WORKOUT_MUTATION_VERSION,
        expectedWorkoutId: request.workoutId,
        expectedRevision: request.revision,
        exercises: request.items,
      }),
    });
  } catch {
    return checkSavedPlan(request);
  }

  const body = await readJson(response);
  if (response.ok && body.workoutId === request.workoutId && Number.isSafeInteger(body.revision)) {
    return { kind: "saved", revision: body.revision as number };
  }
  const code = ERROR_CODES.find((known) => known === body.code);
  if (response.ok || code === undefined || code === "stale_plan") return checkSavedPlan(request);
  return { kind: "failed", code, requestId: typeof body.requestId === "string" ? body.requestId : null };
}
