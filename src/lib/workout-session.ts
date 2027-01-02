import {
  MAX_WORKOUT_EXERCISES,
  areDraftsEqual,
  createDraftFromCurrentPlan,
  isCanonicalUuid,
  validateDraftItems,
  type ManualWorkoutDraftItem,
} from "./manual-workout-builder.ts";
import type { CurrentPlannedWorkout } from "./planned-workouts.ts";

/**
 * A workout in progress. It lives only on this device, because the saved plan has no place for it and a gym can have
 * no signal. The plan changes on the server only when the user finishes.
 */
export type LaneStatus = "todo" | "done" | "skipped";

export interface Lane extends ManualWorkoutDraftItem {
  status: LaneStatus;
}

export interface WorkoutSession {
  version: 1;
  workoutId: string;
  /** The revision of the saved plan that these lanes started from. */
  revision: number;
  updatedAt: number;
  lanes: Lane[];
  /** The exercises that the last save sent. A plan with exactly these exercises is not a change from elsewhere. */
  sentItems?: ManualWorkoutDraftItem[];
}

const KEY_PREFIX = "ptp-workout-session:";
/** An older session belongs to a workout that the user gave up. */
export const SESSION_LIMIT_MS = 7 * 24 * 60 * 60 * 1000;

const toItem = ({ exerciseId, sets, reps }: ManualWorkoutDraftItem): ManualWorkoutDraftItem => ({
  exerciseId,
  sets,
  reps,
});

export function createSession(plan: CurrentPlannedWorkout, now: number): WorkoutSession {
  return {
    version: 1,
    workoutId: plan.id,
    revision: plan.revision,
    updatedAt: now,
    lanes: createDraftFromCurrentPlan(plan.exercises).map((item) => ({ ...item, status: "todo" })),
  };
}

/** The current exercise is the first one that is not done and not skipped. Returns -1 when nothing is left. */
export function getCurrentIndex(lanes: readonly Lane[]): number {
  return lanes.findIndex(({ status }) => status === "todo");
}

export function getNextIndex(lanes: readonly Lane[]): number {
  const current = getCurrentIndex(lanes);
  return current < 0 ? -1 : lanes.findIndex(({ status }, index) => index > current && status === "todo");
}

export function setLaneStatus(lanes: readonly Lane[], exerciseId: string, status: LaneStatus): Lane[] {
  return lanes.map((lane) => (lane.exerciseId === exerciseId ? { ...lane, status } : lane));
}

/** Moves a lane. A lane never goes above the exercises that are already finished. */
export function moveLane(lanes: readonly Lane[], from: number, to: number): Lane[] {
  const first = getCurrentIndex(lanes);
  if (lanes[from]?.status !== "todo" || first < 0) return [...lanes];
  const target = Math.min(Math.max(to, first), lanes.length - 1);
  const next = [...lanes];
  const [lane] = next.splice(from, 1);
  next.splice(target, 0, lane);
  return next;
}

/** "Later": the exercise goes to the end, so a second busy machine does not bring the first one back at once. */
export function sendLaneToBack(lanes: readonly Lane[], exerciseId: string): Lane[] {
  return moveLane(
    lanes,
    lanes.findIndex((lane) => lane.exerciseId === exerciseId),
    lanes.length - 1,
  );
}

export function bringLaneToFront(lanes: readonly Lane[], exerciseId: string): Lane[] {
  return moveLane(
    lanes,
    lanes.findIndex((lane) => lane.exerciseId === exerciseId),
    0,
  );
}

export function replaceLane(lanes: readonly Lane[], exerciseId: string, replacementId: string): Lane[] {
  if (lanes.some((lane) => lane.exerciseId === replacementId)) return [...lanes];
  return lanes.map((lane) => (lane.exerciseId === exerciseId ? { ...lane, exerciseId: replacementId } : lane));
}

export function addLane(lanes: readonly Lane[], item: ManualWorkoutDraftItem): Lane[] {
  if (lanes.length >= MAX_WORKOUT_EXERCISES || lanes.some(({ exerciseId }) => exerciseId === item.exerciseId)) {
    return [...lanes];
  }
  return [...lanes, { ...toItem(item), status: "todo" }];
}

/** The exercises that go into history, in the order of the board. */
export function selectRecordedItems(
  lanes: readonly ManualWorkoutDraftItem[],
  includedIds: ReadonlySet<string>,
): ManualWorkoutDraftItem[] {
  return lanes.filter(({ exerciseId }) => includedIds.has(exerciseId)).map(toItem);
}

export function parseSession(value: unknown): WorkoutSession | null {
  if (typeof value !== "object" || value === null) return null;
  const session = value as Omit<WorkoutSession, "version"> & { version: number };
  const valid =
    session.version === 1 &&
    isCanonicalUuid(session.workoutId) &&
    Number.isSafeInteger(session.revision) &&
    typeof session.updatedAt === "number" &&
    Array.isArray(session.lanes) &&
    validateDraftItems(session.lanes) &&
    session.lanes.every(({ status }) => ["todo", "done", "skipped"].includes(status)) &&
    (session.sentItems === undefined || Array.isArray(session.sentItems));
  return valid ? { ...session, version: 1 } : null;
}

export type SessionReconciliation = "same" | "changed";

/**
 * Joins a stored session with the plan that the server has now. Progress is never lost: an exercise that is done here
 * stays on the board, also when another device removed it from the plan.
 */
export function reconcileSession(
  session: WorkoutSession,
  plan: CurrentPlannedWorkout,
  knownExerciseIds: ReadonlySet<string>,
): { session: WorkoutSession; result: SessionReconciliation } {
  const planItems = createDraftFromCurrentPlan(plan.exercises);
  const isOwnSave = session.sentItems !== undefined && areDraftsEqual(session.sentItems, planItems);
  const planned = new Map(planItems.map((item) => [item.exerciseId, item]));
  const isKnown = (id: string) => planned.has(id) || knownExerciseIds.has(id);

  if (session.revision === plan.revision || isOwnSave) {
    const lanes = session.lanes.filter(({ exerciseId }) => isKnown(exerciseId));
    if (lanes.length > 0) return { session: { ...session, revision: plan.revision, lanes }, result: "same" };
  }

  const kept = session.lanes.flatMap((lane): Lane[] => {
    const item = planned.get(lane.exerciseId);
    if (item) return [{ ...item, status: lane.status }];
    return lane.status === "done" && isKnown(lane.exerciseId) ? [lane] : [];
  });
  const keptIds = new Set(kept.map(({ exerciseId }) => exerciseId));
  const added = planItems.filter(({ exerciseId }) => !keptIds.has(exerciseId));
  return {
    session: {
      version: 1,
      workoutId: plan.id,
      revision: plan.revision,
      updatedAt: session.updatedAt,
      lanes: [...kept, ...added.map((item): Lane => ({ ...item, status: "todo" }))].slice(0, MAX_WORKOUT_EXERCISES),
    },
    result: "changed",
  };
}

export function readSession(workoutId: string): WorkoutSession | null {
  try {
    const session = parseSession(JSON.parse(window.localStorage.getItem(KEY_PREFIX + workoutId) ?? "null"));
    return session?.workoutId === workoutId ? session : null;
  } catch {
    return null;
  }
}

/** Returns false when the browser does not keep the session. */
export function writeSession(session: WorkoutSession): boolean {
  try {
    window.localStorage.setItem(KEY_PREFIX + session.workoutId, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

export function forgetSession(workoutId: string): void {
  try {
    window.localStorage.removeItem(KEY_PREFIX + workoutId);
  } catch {
    // Without storage there is nothing to forget.
  }
}

/** Removes the sessions of workouts that ended on another device or that the user gave up. */
export function forgetOldSessions(now: number): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (!key.startsWith(KEY_PREFIX)) continue;
      const session = readSession(key.slice(KEY_PREFIX.length));
      if (!session || now - session.updatedAt > SESSION_LIMIT_MS) window.localStorage.removeItem(key);
    }
  } catch {
    // Without storage there is nothing to remove.
  }
}
