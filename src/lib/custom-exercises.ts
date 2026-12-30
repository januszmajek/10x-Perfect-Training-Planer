import type { SupabaseClient } from "@supabase/supabase-js";
import { isCanonicalUuid, type CatalogueExercise, type EquipmentType } from "./manual-workout-builder.ts";
import { loadRecoveringMuscles } from "./manual-workouts.ts";
import {
  CATALOGUE_EXERCISE_SELECT,
  mapCatalogueExercise,
  workoutFailure,
  type WorkoutErrorCode,
  type WorkoutFailure,
  type WorkoutFailureLayer,
} from "./planned-workouts.ts";
import type { RecoveryMuscleContext } from "./recovery-aware-catalogue.ts";
import { HISTORY_EQUIPMENT_OPTIONS } from "./workout-history-client.ts";
import type { Database, Enums } from "@/types/database.types";

// The browser also imports this module, so it must not import server-only modules.

/** The version of the create body and of the edit body. */
export const CUSTOM_EXERCISE_REQUEST_VERSION = 2 as const;
export const CUSTOM_EXERCISE_DELETE_REQUEST_VERSION = 1 as const;
export const CUSTOM_EXERCISE_API_PATH = "/api/exercises/custom";
/** Counted in code points, the same as in the database. */
export const MAX_CUSTOM_EXERCISE_NAME_LENGTH = 80;

const REQUEST_KEYS = [
  "equipment",
  "exerciseId",
  "movementPattern",
  "name",
  "primaryMuscles",
  "secondaryMuscles",
  "version",
];
const DELETE_REQUEST_KEYS = ["exerciseId", "version"];
const MUSCLE_CODE_PATTERN = /^[a-z]+(?:_[a-z]+)*$/;
// Control, format (zero-width and bidi), lone surrogate, and other invisible characters. Variation selectors stay,
// because visible characters use them to choose their form.
const REJECTED_NAME_CHARACTER = /(?!\p{Variation_Selector})[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}]/u;
/** A name of only marks and spaces shows nothing. */
const VISIBLE_NAME_CHARACTER = /[^\p{M}\p{White_Space}]/u;

export type CustomExerciseMovementPattern = Enums<"exercise_movement_pattern">;
export const MOVEMENT_PATTERN_OPTIONS = [
  "push",
  "pull",
  "neither",
] as const satisfies readonly CustomExerciseMovementPattern[];

/** The muscle groups of the category upper_body. A test compares this list with the seed. */
export const UPPER_BODY_MUSCLE_CODES: readonly string[] = [
  "chest",
  "lats",
  "upper_back",
  "lower_back",
  "front_delts",
  "side_delts",
  "rear_delts",
  "biceps",
  "triceps",
  "forearms",
];

/** An exercise with an upper-body primary muscle needs a movement pattern. All other exercises have none. */
export function needsMovementPattern(primaryMuscles: readonly string[]): boolean {
  return primaryMuscles.some((code) => UPPER_BODY_MUSCLE_CODES.includes(code));
}

export interface CustomExerciseRequest {
  version: typeof CUSTOM_EXERCISE_REQUEST_VERSION;
  exerciseId: string;
  name: string;
  equipment: EquipmentType;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  /** Null exactly when no primary muscle is in the upper body. */
  movementPattern: CustomExerciseMovementPattern | null;
}

export type CustomExerciseRequestValidation = { valid: true; value: CustomExerciseRequest } | { valid: false };

export interface CustomExerciseDeleteRequest {
  version: typeof CUSTOM_EXERCISE_DELETE_REQUEST_VERSION;
  exerciseId: string;
}

export type CustomExerciseDeleteRequestValidation =
  | { valid: true; value: CustomExerciseDeleteRequest }
  | { valid: false };

export type CustomExerciseErrorCode = WorkoutErrorCode | "name_taken" | "not_found";

export interface CustomExerciseFailure {
  ok: false;
  code: CustomExerciseErrorCode;
  internal: { layer: WorkoutFailureLayer; technicalCode: string };
}

export type CustomExerciseResult<T = CatalogueExercise> = { ok: true; data: T } | CustomExerciseFailure;

/** The success answer of the edit route. */
export interface CustomExerciseUpdate {
  exercise: CatalogueExercise;
  /** Every muscle that recovers now, or null when the server could not read it after the edit. */
  recoveringMuscles: RecoveryMuscleContext[] | null;
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).sort().join("\0") === keys.join("\0");
}

/** Returns the name in the form that is stored, or null when the name is not allowed. */
export function normalizeCustomExerciseName(input: string): string | null {
  // Tabs and line breaks are white space, so they become spaces before the control character check.
  const name = input
    .normalize("NFC")
    .replace(/\p{White_Space}+/gu, " ")
    .replace(/^ | $/g, "");

  if (
    REJECTED_NAME_CHARACTER.test(name) ||
    !VISIBLE_NAME_CHARACTER.test(name) ||
    // Array.from counts code points, which is what the database counts.
    Array.from(name).length > MAX_CUSTOM_EXERCISE_NAME_LENGTH
  ) {
    return null;
  }

  return name;
}

function isMuscleCodeList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((code) => typeof code === "string" && MUSCLE_CODE_PATTERN.test(code));
}

/** Reads the create body and the edit body, which are the same. The database decides which muscle codes exist. */
export function parseCustomExerciseRequest(input: unknown): CustomExerciseRequestValidation {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return { valid: false };

  const record = input as Record<string, unknown>;
  if (!hasExactKeys(record, REQUEST_KEYS)) return { valid: false };

  const { version, exerciseId, equipment, primaryMuscles, secondaryMuscles } = record;
  const name = typeof record.name === "string" ? normalizeCustomExerciseName(record.name) : null;
  const knownEquipment = HISTORY_EQUIPMENT_OPTIONS.find((option) => option === equipment);
  const movementPattern =
    record.movementPattern === null
      ? null
      : MOVEMENT_PATTERN_OPTIONS.find((option) => option === record.movementPattern);

  if (
    version !== CUSTOM_EXERCISE_REQUEST_VERSION ||
    !isCanonicalUuid(exerciseId) ||
    name === null ||
    knownEquipment === undefined ||
    movementPattern === undefined ||
    !isMuscleCodeList(primaryMuscles) ||
    !isMuscleCodeList(secondaryMuscles) ||
    primaryMuscles.length === 0
  ) {
    return { valid: false };
  }

  const muscles = [...primaryMuscles, ...secondaryMuscles];
  if (new Set(muscles).size !== muscles.length) return { valid: false };
  if (needsMovementPattern(primaryMuscles) !== (movementPattern !== null)) return { valid: false };

  return {
    valid: true,
    value: {
      version: CUSTOM_EXERCISE_REQUEST_VERSION,
      exerciseId,
      name,
      equipment: knownEquipment,
      primaryMuscles: [...primaryMuscles],
      secondaryMuscles: [...secondaryMuscles],
      movementPattern,
    },
  };
}

export function parseCustomExerciseDeleteRequest(input: unknown): CustomExerciseDeleteRequestValidation {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return { valid: false };

  const record = input as Record<string, unknown>;
  const { version, exerciseId } = record;
  // The delete function answers not_found for a null ID, so the ID is checked here.
  if (
    !hasExactKeys(record, DELETE_REQUEST_KEYS) ||
    version !== CUSTOM_EXERCISE_DELETE_REQUEST_VERSION ||
    !isCanonicalUuid(exerciseId)
  ) {
    return { valid: false };
  }

  return { valid: true, value: { version: CUSTOM_EXERCISE_DELETE_REQUEST_VERSION, exerciseId } };
}

function isMuscleTag(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const tag = value as Record<string, unknown>;
  return (
    typeof tag.code === "string" &&
    typeof tag.name === "string" &&
    (tag.category === "upper_body" || tag.category === "lower_body" || tag.category === "core") &&
    (tag.role === "primary" || tag.role === "secondary") &&
    Number.isSafeInteger(tag.recoveryHours)
  );
}

/** Reads the exercise in the success answer of the create route and of the edit route. Returns null unless it describes the requested exercise. */
export function parseCustomExerciseResponse(input: unknown, exerciseId: string): CatalogueExercise | null {
  if (typeof input !== "object" || input === null) return null;
  const { exercise } = input as { exercise?: unknown };
  if (typeof exercise !== "object" || exercise === null) return null;

  const record = exercise as Record<string, unknown>;
  if (
    record.id !== exerciseId ||
    typeof record.name !== "string" ||
    !HISTORY_EQUIPMENT_OPTIONS.some((option) => option === record.equipment) ||
    record.isCustom !== true ||
    record.isDeleted !== false ||
    !Array.isArray(record.muscles) ||
    !record.muscles.every(isMuscleTag)
  ) {
    return null;
  }

  return exercise as CatalogueExercise;
}

function isRecoveryMuscle(value: unknown): value is RecoveryMuscleContext {
  if (typeof value !== "object" || value === null) return false;
  const muscle = value as Record<string, unknown>;
  return (
    typeof muscle.code === "string" &&
    typeof muscle.name === "string" &&
    typeof muscle.recoveringUntil === "string" &&
    typeof muscle.remainingMilliseconds === "number"
  );
}

/** Reads the success answer of the edit route. An unreadable recovery list becomes null, because the edit succeeded. */
export function parseCustomExerciseUpdateResponse(input: unknown, exerciseId: string): CustomExerciseUpdate | null {
  const exercise = parseCustomExerciseResponse(input, exerciseId);
  if (!exercise) return null;
  const { recoveringMuscles } = input as { recoveringMuscles?: unknown };

  return {
    exercise,
    recoveringMuscles:
      Array.isArray(recoveringMuscles) && recoveringMuscles.every(isRecoveryMuscle) ? recoveringMuscles : null,
  };
}

/** Reads the success answer of the delete route. */
export function parseCustomExerciseDeleteResponse(input: unknown, exerciseId: string): boolean {
  return typeof input === "object" && input !== null && (input as { exerciseId?: unknown }).exerciseId === exerciseId;
}

const RPC_ERROR_CODES: Partial<Record<string, CustomExerciseErrorCode>> = {
  CE001: "name_taken",
  CE002: "not_found",
  CE003: "validation_failed",
  CE004: "unauthenticated",
};

function rpcFailure(sqlState: string): CustomExerciseFailure {
  const code = RPC_ERROR_CODES[sqlState];
  if (!code) return workoutFailure("persistence_failed", "database", "UNKNOWN_SQLSTATE");
  return { ok: false, code, internal: { layer: "database", technicalCode: sqlState } };
}

function invalidRpcResult(): WorkoutFailure {
  return workoutFailure("persistence_failed", "database", "INVALID_RPC_RESULT");
}

function exerciseArguments(request: CustomExerciseRequest) {
  return {
    p_exercise_id: request.exerciseId,
    p_name: request.name,
    p_equipment: request.equipment,
    p_primary_muscles: request.primaryMuscles,
    p_secondary_muscles: request.secondaryMuscles,
    // The argument has the default null, so no value means null.
    p_movement_pattern: request.movementPattern ?? undefined,
  };
}

async function readSavedExercise(
  client: SupabaseClient<Database>,
  exerciseId: string,
  missingCode: string,
): Promise<CustomExerciseResult> {
  const { data, error } = await client
    .from("exercises")
    .select(CATALOGUE_EXERCISE_SELECT)
    .eq("id", exerciseId)
    .maybeSingle();

  if (error) return workoutFailure("persistence_failed", "database", error.code);
  if (!data) return workoutFailure("persistence_failed", "database", missingCode);

  return { ok: true, data: mapCatalogueExercise(data) };
}

/** Creates the exercise, or finds it again after a retry, and returns it in catalogue form. */
export async function createCustomExercise(
  client: SupabaseClient<Database>,
  userId: string | null,
  request: CustomExerciseRequest,
): Promise<CustomExerciseResult> {
  if (!userId) return workoutFailure("unauthenticated", "service", "AUTH_MISSING");

  const created = await client.rpc("create_custom_exercise", exerciseArguments(request));
  if (created.error) return rpcFailure(created.error.code);
  if (created.data !== request.exerciseId) return invalidRpcResult();

  return readSavedExercise(client, request.exerciseId, "CREATED_EXERCISE_MISSING");
}

/**
 * Edits the exercise. A repeat with the same values is safe. A failed recovery read does not undo the edit, so the
 * result is still a success and `recoveryFailure` holds the diagnostics for the log.
 */
export async function updateCustomExercise(
  client: SupabaseClient<Database>,
  userId: string | null,
  request: CustomExerciseRequest,
): Promise<CustomExerciseResult<CustomExerciseUpdate & { recoveryFailure?: WorkoutFailure["internal"] }>> {
  if (!userId) return workoutFailure("unauthenticated", "service", "AUTH_MISSING");

  const updated = await client.rpc("update_custom_exercise", exerciseArguments(request));
  if (updated.error) return rpcFailure(updated.error.code);
  if (updated.data !== request.exerciseId) return invalidRpcResult();

  const exercise = await readSavedExercise(client, request.exerciseId, "UPDATED_EXERCISE_MISSING");
  if (!exercise.ok) return exercise;

  const recovery = await loadRecoveringMuscles(client, userId);
  return {
    ok: true,
    data: recovery.ok
      ? { exercise: exercise.data, recoveringMuscles: recovery.data }
      : { exercise: exercise.data, recoveringMuscles: null, recoveryFailure: recovery.internal },
  };
}

/** Deletes the exercise. A repeated delete succeeds. */
export async function deleteCustomExercise(
  client: SupabaseClient<Database>,
  userId: string | null,
  request: CustomExerciseDeleteRequest,
): Promise<CustomExerciseResult<{ exerciseId: string }>> {
  if (!userId) return workoutFailure("unauthenticated", "service", "AUTH_MISSING");

  const { data, error } = await client.rpc("delete_custom_exercise", { p_exercise_id: request.exerciseId });
  if (error) return rpcFailure(error.code);
  if (data !== request.exerciseId) return invalidRpcResult();

  return { ok: true, data: { exerciseId: data } };
}
