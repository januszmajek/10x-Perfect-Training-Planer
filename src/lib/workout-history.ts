import type { SupabaseClient } from "@supabase/supabase-js";
import { polishName, type LoadedHistoryEntry, type LoadedHistoryPage } from "./exercise-names.ts";
import { isCanonicalUuid } from "./manual-workout-builder.ts";
import {
  deduplicateHistoryMuscleOptions,
  encodeWorkoutHistoryCursor,
  isCompletedWorkoutHistoryEntry,
  parseWorkoutHistorySearchParams,
  WORKOUT_HISTORY_PAGE_SIZE,
  type CompletedWorkoutHistoryEntry,
  type MuscleOption,
  type WorkoutHistoryCursor,
  type WorkoutHistoryFilters,
} from "./workout-history-client.ts";
import {
  buildHistoryMembershipSelect,
  buildWorkoutHistoryCursorPredicate,
  historyMembershipFilters,
} from "./workout-history-query.ts";
import { workoutFailure, type WorkoutFailure, type WorkoutResult } from "./planned-workouts.ts";
import type { Database } from "@/types/database.types";

type WorkoutClient = SupabaseClient<Database>;

interface HistoryMembership {
  id: string;
  completedAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toCanonicalTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const timestamp = new Date(value);
  return Number.isFinite(timestamp.getTime()) ? timestamp.toISOString() : null;
}

function asHistoryMembership(value: unknown): HistoryMembership | null {
  if (!isRecord(value) || typeof value.id !== "string") return null;
  const completedAt = toCanonicalTimestamp(value.completed_at);
  return completedAt ? { id: value.id, completedAt } : null;
}

function mapHistoryDetail(value: unknown): LoadedHistoryEntry | null {
  if (!isRecord(value) || !Array.isArray(value.workout_exercises)) return null;
  const exercises: CompletedWorkoutHistoryEntry["exercises"] = [];
  const polishNames = new Map<string, { namePl?: string }>();

  for (const item of value.workout_exercises) {
    if (!isRecord(item) || !isRecord(item.exercises) || !Array.isArray(item.exercises.exercise_muscle_groups))
      return null;
    if (
      !isCanonicalUuid(item.exercise_id) ||
      typeof item.exercises.name !== "string" ||
      typeof item.position !== "number" ||
      !Number.isSafeInteger(item.position) ||
      typeof item.sets !== "number" ||
      !Number.isSafeInteger(item.sets) ||
      typeof item.reps !== "number" ||
      !Number.isSafeInteger(item.reps)
    ) {
      return null;
    }
    const muscles: CompletedWorkoutHistoryEntry["exercises"][number]["muscles"] = [];
    for (const tag of item.exercises.exercise_muscle_groups) {
      if (!isRecord(tag) || !isRecord(tag.muscle_groups)) return null;
      const role = tag.role;
      if (
        typeof tag.muscle_group_code !== "string" ||
        typeof tag.muscle_groups.name !== "string" ||
        (role !== "primary" && role !== "secondary")
      ) {
        return null;
      }
      muscles.push({ code: tag.muscle_group_code, name: tag.muscle_groups.name, role });
    }
    polishNames.set(item.exercise_id, polishName(item.exercises.name_pl));
    exercises.push({
      exerciseId: item.exercise_id,
      name: item.exercises.name,
      position: item.position,
      sets: item.sets,
      reps: item.reps,
      muscles,
    });
  }

  const mapped = {
    id: value.id,
    origin: value.origin,
    createdAt: toCanonicalTimestamp(value.created_at),
    completedAt: toCanonicalTimestamp(value.completed_at),
    exercises: exercises.sort((left, right) => left.position - right.position),
  };
  if (!isCompletedWorkoutHistoryEntry(mapped)) return null;
  // The check allows only the fields of the browser, so the Polish names come after it.
  return {
    ...mapped,
    exercises: mapped.exercises.map((exercise) => ({ ...exercise, ...polishNames.get(exercise.exerciseId) })),
  };
}

function historyFailure(technicalCode: string): WorkoutFailure {
  return workoutFailure("persistence_failed", "service", technicalCode);
}

async function loadHistoryMuscleOptions(client: WorkoutClient): Promise<WorkoutResult<MuscleOption[]>> {
  const { data, error } = await client.from("muscle_groups").select("code,name");
  if (error) return workoutFailure("persistence_failed", "database", error.code);
  const options = (data as unknown[]).flatMap<MuscleOption>((item) => {
    if (!isRecord(item)) return [];
    const { code, name } = item;
    return typeof code === "string" && typeof name === "string" && name.trim() ? [{ code, name }] : [];
  });
  const uniqueOptions = deduplicateHistoryMuscleOptions(options);
  if (uniqueOptions.length === 0) return historyFailure("INVALID_MUSCLE_OPTION");
  return {
    ok: true,
    data: uniqueOptions.sort((left, right) => left.name.localeCompare(right.name)),
  };
}

/**
 * Finds one page of workouts that match the muscle and equipment filters. The table query is slow for this on a long
 * history. Returns null when the caller must use the table query.
 */
async function findFilteredMembership(
  client: WorkoutClient,
  filters: WorkoutHistoryFilters,
  cursor: WorkoutHistoryCursor | null,
) {
  const equipment = filters.equipment ?? [];
  if (filters.muscles.length === 0 && equipment.length === 0) return null;

  const result = await client.rpc(
    "find_completed_workouts",
    {
      p_muscles: filters.muscles,
      p_equipment: equipment,
      p_limit: WORKOUT_HISTORY_PAGE_SIZE + 1,
      p_completed_from: filters.completedFrom,
      p_completed_before: filters.completedBefore,
      p_cursor_completed_at: cursor?.completedAt,
      p_cursor_id: cursor?.id,
    },
    // The client repeats only GET requests after a network error.
    { get: true },
  );
  // The database does not have the function yet.
  return result.error?.code === "PGRST202" ? null : result;
}

export async function loadCompletedWorkoutHistory(
  client: WorkoutClient,
  userId: string,
  filters: WorkoutHistoryFilters,
  cursor: WorkoutHistoryCursor | null = null,
): Promise<WorkoutResult<LoadedHistoryPage>> {
  const muscleFilters = historyMembershipFilters(filters.muscles);
  let query = client
    .from("workouts")
    .select(buildHistoryMembershipSelect(filters.muscles, filters.equipment ?? []))
    .eq("user_id", userId)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(WORKOUT_HISTORY_PAGE_SIZE + 1);

  if (filters.completedFrom) query = query.gte("completed_at", filters.completedFrom);
  if (filters.completedBefore) query = query.lt("completed_at", filters.completedBefore);
  for (const { alias, code } of muscleFilters) {
    query = query.eq(`${alias}.exercises.exercise_muscle_groups.muscle_group_code`, code);
  }
  if (filters.equipment?.length) query = query.in("equipment_match.exercises.equipment", filters.equipment);
  if (cursor) {
    query = query.or(buildWorkoutHistoryCursorPredicate(cursor));
  }

  // The table query is sent only when it is awaited.
  const { data: rawMembership, error: membershipError } =
    (await findFilteredMembership(client, filters, cursor)) ?? (await query);
  if (membershipError) return workoutFailure("persistence_failed", "database", membershipError.code);
  const membership = (rawMembership as unknown[]).map(asHistoryMembership);
  if (membership.some((item) => item === null)) return historyFailure("INVALID_MEMBERSHIP_ROW");

  const ordered = membership as HistoryMembership[];
  if (new Set(ordered.map((item) => item.id)).size !== ordered.length) return historyFailure("DUPLICATE_MEMBERSHIP");
  const pageMembership = ordered.slice(0, WORKOUT_HISTORY_PAGE_SIZE);
  if (pageMembership.length === 0) return { ok: true, data: { entries: [], nextCursor: null } };

  const { data: rawDetails, error: detailError } = await client
    .from("workouts")
    .select(
      "id,origin,created_at,completed_at,workout_exercises(exercise_id,position,sets,reps,exercises(name,name_pl,exercise_muscle_groups(muscle_group_code,role,muscle_groups(name))))",
    )
    .eq("user_id", userId)
    .eq("status", "completed")
    .in(
      "id",
      pageMembership.map((item) => item.id),
    );
  if (detailError) return workoutFailure("persistence_failed", "database", detailError.code);

  const details = new Map<string, LoadedHistoryEntry>();
  for (const rawDetail of rawDetails as unknown[]) {
    const detail = mapHistoryDetail(rawDetail);
    if (!detail || details.has(detail.id)) return historyFailure("INVALID_DETAIL_ROW");
    details.set(detail.id, detail);
  }
  if (details.size !== pageMembership.length) return historyFailure("MISSING_DETAIL_ROW");

  const entries: LoadedHistoryEntry[] = [];
  for (const member of pageMembership) {
    const detail = details.get(member.id);
    if (detail?.completedAt !== member.completedAt) return historyFailure("DETAIL_MEMBERSHIP_MISMATCH");
    entries.push(detail);
  }

  const nextCursor =
    ordered.length > WORKOUT_HISTORY_PAGE_SIZE
      ? encodeWorkoutHistoryCursor({
          completedAt: pageMembership[WORKOUT_HISTORY_PAGE_SIZE - 1].completedAt,
          id: pageMembership[WORKOUT_HISTORY_PAGE_SIZE - 1].id,
        })
      : null;
  if (ordered.length > WORKOUT_HISTORY_PAGE_SIZE && !nextCursor) return historyFailure("INVALID_NEXT_CURSOR");

  return { ok: true, data: { entries, nextCursor } };
}

/**
 * Loads the muscle options and starts the history query at the same time. Only the options can prove that a muscle in
 * the URL exists, so the caller must validate the URL against them before it awaits `history`.
 * `history` is null when the URL is invalid for any set of options.
 */
export async function loadHistoryWithMuscleOptions(
  client: WorkoutClient,
  userId: string,
  params: URLSearchParams,
  rejectUnknownParameters: boolean,
): Promise<{
  options: WorkoutResult<MuscleOption[]>;
  history: Promise<WorkoutResult<LoadedHistoryPage>> | null;
}> {
  const parsed = parseWorkoutHistorySearchParams(params, undefined, rejectUnknownParameters);
  const history = parsed.valid ? loadCompletedWorkoutHistory(client, userId, parsed.filters, parsed.cursor) : null;
  // The caller does not await this query when the URL is rejected.
  history?.catch(() => undefined);
  return { options: await loadHistoryMuscleOptions(client), history };
}
