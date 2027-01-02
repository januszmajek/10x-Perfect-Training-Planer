import type { SupabaseClient } from "@supabase/supabase-js";
import type { LoadedPlannedWorkout, WithPolishName } from "./exercise-names.ts";
import type { ManualWorkoutRequest } from "./manual-workout-builder.ts";
import {
  loadCurrentPlannedWorkout,
  loadRecentCompletedRecoveryWorkouts,
  loadWorkoutCatalogue,
  workoutFailure,
  type CurrentPlannedWorkout,
  type WorkoutErrorCode,
  type WorkoutResult,
} from "./planned-workouts.ts";
import {
  projectRecoveringMuscles,
  projectRecoveryAwareCatalogue,
  type RecoveryAwareCatalogueExercise,
  type RecoveryMuscleContext,
} from "./recovery-aware-catalogue.ts";
import type { Database, Json } from "@/types/database.types";

type WorkoutClient = SupabaseClient<Database>;

/** The longest recovery window in the seeded catalogue (legs and back). */
const EXPECTED_MAXIMUM_RECOVERY_HOURS = 72;

export type ManualWorkoutErrorCode = WorkoutErrorCode;
export type ManualWorkoutResult<T> = WorkoutResult<T>;
export type { CurrentPlannedWorkout };

export interface WorkoutBuilderData {
  catalogue: WithPolishName<RecoveryAwareCatalogueExercise>[];
  currentPlan: LoadedPlannedWorkout | null;
}

function recoveryHistoryReader(client: WorkoutClient, userId: string) {
  const now = Date.now();
  return (hours: number) =>
    loadRecentCompletedRecoveryWorkouts(client, userId, new Date(now - hours * 60 * 60 * 1000).toISOString());
}

/** Returns every muscle that recovers now. The catalogue is not necessary for this. */
export async function loadRecoveringMuscles(
  client: WorkoutClient,
  userId: string,
): Promise<ManualWorkoutResult<RecoveryMuscleContext[]>> {
  const loadRecoveryHistory = recoveryHistoryReader(client, userId);
  const [policyResult, expectedRecoveryResult] = await Promise.all([
    client
      .from("muscle_groups")
      .select("recovery_hours")
      .order("recovery_hours", { ascending: false })
      .limit(1)
      .maybeSingle(),
    loadRecoveryHistory(EXPECTED_MAXIMUM_RECOVERY_HOURS),
  ]);

  if (policyResult.error) return workoutFailure("persistence_failed", "database", policyResult.error.code);
  const maximumRecoveryHours = policyResult.data?.recovery_hours;
  if (typeof maximumRecoveryHours !== "number" || !Number.isSafeInteger(maximumRecoveryHours)) {
    return workoutFailure("persistence_failed", "service", "INVALID_RECOVERY_POLICY");
  }
  const recoveryHistoryResult =
    maximumRecoveryHours > EXPECTED_MAXIMUM_RECOVERY_HOURS
      ? await loadRecoveryHistory(maximumRecoveryHours)
      : expectedRecoveryResult;
  if (!recoveryHistoryResult.ok) return recoveryHistoryResult;

  return { ok: true, data: projectRecoveringMuscles(recoveryHistoryResult.data) };
}

export async function loadWorkoutBuilderData(
  client: WorkoutClient,
  userId: string | null,
): Promise<ManualWorkoutResult<WorkoutBuilderData>> {
  if (!userId) return workoutFailure("unauthenticated", "service", "AUTH_MISSING");

  const loadRecoveryHistory = recoveryHistoryReader(client, userId);
  const [catalogueResult, currentPlanResult, expectedRecoveryResult] = await Promise.all([
    loadWorkoutCatalogue(client),
    loadCurrentPlannedWorkout(client, userId),
    loadRecoveryHistory(EXPECTED_MAXIMUM_RECOVERY_HOURS),
  ]);

  if (!catalogueResult.ok) return catalogueResult;
  const maximumRecoveryHours = Math.max(
    ...catalogueResult.data.flatMap((exercise) => exercise.muscles.map((muscle) => muscle.recoveryHours)),
  );
  if (!Number.isSafeInteger(maximumRecoveryHours) || maximumRecoveryHours < 1) {
    return workoutFailure("persistence_failed", "service", "INVALID_RECOVERY_POLICY");
  }
  // Extra history is harmless, because the projection applies each muscle's own window. Missing history is not.
  const recoveryHistoryResult =
    maximumRecoveryHours > EXPECTED_MAXIMUM_RECOVERY_HOURS
      ? await loadRecoveryHistory(maximumRecoveryHours)
      : expectedRecoveryResult;

  if (!currentPlanResult.ok) return currentPlanResult;
  if (!recoveryHistoryResult.ok) return recoveryHistoryResult;

  // A deleted exercise stays only for the plan that already contains it.
  const plannedIds = new Set(currentPlanResult.data?.exercises.map(({ exerciseId }) => exerciseId));
  const catalogue = catalogueResult.data.filter(({ id, isDeleted }) => !isDeleted || plannedIds.has(id));

  return {
    ok: true,
    data: {
      catalogue: projectRecoveryAwareCatalogue(catalogue, recoveryHistoryResult.data),
      currentPlan: currentPlanResult.data,
    },
  };
}

export async function saveManualPlannedWorkout(
  client: WorkoutClient,
  userId: string | null,
  request: ManualWorkoutRequest,
): Promise<ManualWorkoutResult<{ workoutId: string }>> {
  if (!userId) return workoutFailure("unauthenticated", "service", "AUTH_MISSING");

  // The RPC rejects unknown exercises itself (MW003).
  const exercises: Json = request.exercises.map(({ exerciseId, sets, reps }) => ({
    exercise_id: exerciseId,
    sets,
    reps,
  }));
  let rpcArgs: Database["public"]["Functions"]["save_manual_planned_workout"]["Args"];
  if (request.replaceExisting) {
    if (request.expectedWorkoutId === null || request.expectedRevision === null) {
      return workoutFailure("validation_failed", "service", "EXPECTED_PLAN_MISSING");
    }
    rpcArgs = {
      p_exercises: exercises,
      p_replace_existing: true,
      p_expected_workout_id: request.expectedWorkoutId,
      p_expected_revision: request.expectedRevision,
    };
  } else {
    rpcArgs = { p_exercises: exercises, p_replace_existing: false };
  }

  const { data, error } = await client.rpc("save_manual_planned_workout", rpcArgs);
  if (error) {
    const knownCodes: Partial<Record<string, ManualWorkoutErrorCode>> = {
      MW001: "confirmation_required",
      MW002: "stale_plan",
      MW003: "validation_failed",
      MW004: "unauthenticated",
    };
    const code = knownCodes[error.code];
    return workoutFailure(code ?? "persistence_failed", "database", code ? error.code : "UNKNOWN_SQLSTATE");
  }
  if (!data) return workoutFailure("persistence_failed", "database", "EMPTY_RPC_RESULT");

  return { ok: true, data: { workoutId: data } };
}
