import type { SupabaseClient } from "@supabase/supabase-js";
import { isCanonicalUuid, type CatalogueExercise, type EquipmentType } from "./manual-workout-builder.ts";
import {
  CATALOGUE_EXERCISE_SELECT,
  mapCatalogueExercise,
  workoutFailure,
  type WorkoutErrorCode,
  type WorkoutFailureLayer,
} from "./planned-workouts.ts";
import { HISTORY_EQUIPMENT_OPTIONS } from "./workout-history-client.ts";
import type { Database } from "@/types/database.types";

// The browser also imports this module, so it must not import server-only modules.

export const CUSTOM_EXERCISE_REQUEST_VERSION = 1 as const;
export const CUSTOM_EXERCISE_API_PATH = "/api/exercises/custom";
/** Counted in code points, the same as in the database. */
export const MAX_CUSTOM_EXERCISE_NAME_LENGTH = 80;

const REQUEST_KEYS = ["equipment", "exerciseId", "name", "primaryMuscles", "secondaryMuscles", "version"];
const MUSCLE_CODE_PATTERN = /^[a-z]+(?:_[a-z]+)*$/;
// Control, format (zero-width and bidi), lone surrogate, and other invisible characters. Variation selectors stay,
// because visible characters use them to choose their form.
const REJECTED_NAME_CHARACTER = /(?!\p{Variation_Selector})[\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}]/u;
/** A name of only marks and spaces shows nothing. */
const VISIBLE_NAME_CHARACTER = /[^\p{M}\p{White_Space}]/u;

export interface CustomExerciseRequest {
  version: typeof CUSTOM_EXERCISE_REQUEST_VERSION;
  exerciseId: string;
  name: string;
  equipment: EquipmentType;
  primaryMuscles: string[];
  secondaryMuscles: string[];
}

export type CustomExerciseRequestValidation = { valid: true; value: CustomExerciseRequest } | { valid: false };

export type CustomExerciseErrorCode = WorkoutErrorCode | "name_taken";

export type CustomExerciseResult =
  | { ok: true; data: CatalogueExercise }
  | {
      ok: false;
      code: CustomExerciseErrorCode;
      internal: { layer: WorkoutFailureLayer; technicalCode: string };
    };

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

/** The database decides which muscle codes exist. */
export function parseCustomExerciseRequest(input: unknown): CustomExerciseRequestValidation {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return { valid: false };

  const record = input as Record<string, unknown>;
  if (Object.keys(record).sort().join("\0") !== REQUEST_KEYS.join("\0")) return { valid: false };

  const { version, exerciseId, equipment, primaryMuscles, secondaryMuscles } = record;
  const name = typeof record.name === "string" ? normalizeCustomExerciseName(record.name) : null;
  const knownEquipment = HISTORY_EQUIPMENT_OPTIONS.find((option) => option === equipment);

  if (
    version !== CUSTOM_EXERCISE_REQUEST_VERSION ||
    !isCanonicalUuid(exerciseId) ||
    name === null ||
    knownEquipment === undefined ||
    !isMuscleCodeList(primaryMuscles) ||
    !isMuscleCodeList(secondaryMuscles) ||
    primaryMuscles.length === 0
  ) {
    return { valid: false };
  }

  const muscles = [...primaryMuscles, ...secondaryMuscles];
  if (new Set(muscles).size !== muscles.length) return { valid: false };

  return {
    valid: true,
    value: {
      version: CUSTOM_EXERCISE_REQUEST_VERSION,
      exerciseId,
      name,
      equipment: knownEquipment,
      primaryMuscles: [...primaryMuscles],
      secondaryMuscles: [...secondaryMuscles],
    },
  };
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

/** Reads the success answer of the create route. Returns null unless it describes the requested exercise. */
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
    !Array.isArray(record.muscles) ||
    !record.muscles.every(isMuscleTag)
  ) {
    return null;
  }

  return exercise as CatalogueExercise;
}

const RPC_ERROR_CODES: Partial<Record<string, CustomExerciseErrorCode>> = {
  CE001: "name_taken",
  CE003: "validation_failed",
  CE004: "unauthenticated",
};

/** Creates the exercise, or finds it again after a retry, and returns it in catalogue form. */
export async function createCustomExercise(
  client: SupabaseClient<Database>,
  userId: string | null,
  request: CustomExerciseRequest,
): Promise<CustomExerciseResult> {
  if (!userId) return workoutFailure("unauthenticated", "service", "AUTH_MISSING");

  const created = await client.rpc("create_custom_exercise", {
    p_exercise_id: request.exerciseId,
    p_name: request.name,
    p_equipment: request.equipment,
    p_primary_muscles: request.primaryMuscles,
    p_secondary_muscles: request.secondaryMuscles,
  });

  if (created.error) {
    const code = RPC_ERROR_CODES[created.error.code];
    if (!code) return workoutFailure("persistence_failed", "database", "UNKNOWN_SQLSTATE");
    return { ok: false, code, internal: { layer: "database", technicalCode: created.error.code } };
  }
  if (created.data !== request.exerciseId)
    return workoutFailure("persistence_failed", "database", "INVALID_RPC_RESULT");

  const { data, error } = await client
    .from("exercises")
    .select(CATALOGUE_EXERCISE_SELECT)
    .eq("id", request.exerciseId)
    .maybeSingle();

  if (error) return workoutFailure("persistence_failed", "database", error.code);
  if (!data) return workoutFailure("persistence_failed", "database", "CREATED_EXERCISE_MISSING");

  return { ok: true, data: mapCatalogueExercise(data) };
}
