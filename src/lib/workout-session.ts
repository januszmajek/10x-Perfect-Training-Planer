import {
  createDraftFromCurrentPlan,
  createDraftItem,
  isCanonicalUuid,
  MAX_WORKOUT_EXERCISES,
  validateDraftItems,
  type ManualWorkoutDraftItem,
} from "./manual-workout-builder.ts";
import type { CurrentPlannedWorkout } from "./planned-workouts.ts";

const STORAGE_KEY = "ptp-workout-session";
const STORAGE_VERSION = 1;
const FORGOTTEN_EVENT = "ptp-workout-session-forgotten";

export type SessionStatus = "todo" | "done" | "skipped";

export interface SessionItem extends ManualWorkoutDraftItem {
  status: SessionStatus;
}

/**
 * A workout in progress. It lives on the device only, so it also works without a connection.
 *
 * Exercises that are done or skipped always come before the ones to do. Thus the first one to do is the current
 * exercise, and no separate position can disagree with the list.
 */
export interface WorkoutSession {
  workoutId: string;
  /** The revision of the saved plan that this session follows. */
  revision: number;
  items: SessionItem[];
}

type Plan = Pick<CurrentPlannedWorkout, "id" | "revision" | "exercises">;

export function startSession(plan: Plan): WorkoutSession {
  return {
    workoutId: plan.id,
    revision: plan.revision,
    items: createDraftFromCurrentPlan(plan.exercises).map((item) => ({ ...item, status: "todo" })),
  };
}

const todoItems = (session: WorkoutSession) => session.items.filter(({ status }) => status === "todo");
const settledItems = (session: WorkoutSession) => session.items.filter(({ status }) => status !== "todo");

export function currentItem(session: WorkoutSession): SessionItem | null {
  return todoItems(session).at(0) ?? null;
}

export function nextItem(session: WorkoutSession): SessionItem | null {
  return todoItems(session).at(1) ?? null;
}

/** Marks an exercise. One that leaves or enters the queue moves to the border between the two parts of the list. */
export function setStatus(session: WorkoutSession, exerciseId: string, status: SessionStatus): WorkoutSession {
  const item = session.items.find((candidate) => candidate.exerciseId === exerciseId);
  if (!item || item.status === status) return session;
  const marked = { ...item, status };
  if (item.status !== "todo" && status !== "todo") {
    return { ...session, items: session.items.map((candidate) => (candidate === item ? marked : candidate)) };
  }
  const others = { ...session, items: session.items.filter((candidate) => candidate !== item) };
  return { ...session, items: [...settledItems(others), marked, ...todoItems(others)] };
}

/** Makes an exercise the current one. It also takes back a mark. */
export function doNow(session: WorkoutSession, exerciseId: string): WorkoutSession {
  const item = session.items.find((candidate) => candidate.exerciseId === exerciseId);
  if (!item || item === currentItem(session)) return session;
  const others = { ...session, items: session.items.filter((candidate) => candidate !== item) };
  return { ...session, items: [...settledItems(others), { ...item, status: "todo" }, ...todoItems(others)] };
}

/** Moves the current exercise to the end of the queue, so a second "Later" never brings it straight back. */
export function doLater(session: WorkoutSession): WorkoutSession {
  const [current, ...rest] = todoItems(session);
  if (rest.length === 0) return session;
  return { ...session, items: [...settledItems(session), ...rest, current] };
}

/** Moves an exercise inside the queue. The index counts only the exercises to do. */
export function moveInQueue(session: WorkoutSession, from: number, to: number): WorkoutSession {
  const queue = todoItems(session);
  if (from === to || !(from in queue) || !(to in queue)) return session;
  queue.splice(to, 0, ...queue.splice(from, 1));
  return { ...session, items: [...settledItems(session), ...queue] };
}

export function replaceInSession(session: WorkoutSession, exerciseId: string, replacementId: string): WorkoutSession {
  if (session.items.some((item) => item.exerciseId === replacementId)) return session;
  const replaced = {
    ...session,
    items: session.items.map(
      (item): SessionItem =>
        item.exerciseId === exerciseId ? { ...item, exerciseId: replacementId, status: "todo" } : item,
    ),
  };
  return { ...replaced, items: [...settledItems(replaced), ...todoItems(replaced)] };
}

export function addToSession(session: WorkoutSession, exerciseId: string): WorkoutSession {
  if (session.items.length >= MAX_WORKOUT_EXERCISES) return session;
  if (session.items.some((item) => item.exerciseId === exerciseId)) return session;
  return { ...session, items: [...session.items, { ...createDraftItem(exerciseId), status: "todo" }] };
}

/** What goes into the history: only the exercises that are done, in the order in which they were marked. */
export function recordedItems(session: WorkoutSession): ManualWorkoutDraftItem[] {
  return session.items
    .filter(({ status }) => status === "done")
    .map(({ exerciseId, sets, reps }) => ({ exerciseId, sets, reps }));
}

/**
 * Joins the session of this device with the saved plan.
 *
 * After a change elsewhere the saved plan decides which exercises are left, but an exercise that is done stays: it was
 * trained, and the plan cannot know that.
 */
export function reconcileSession(
  stored: WorkoutSession | null,
  plan: Plan,
): { session: WorkoutSession; changedElsewhere: boolean } {
  const fresh = startSession(plan);
  if (stored?.workoutId !== plan.id) return { session: fresh, changedElsewhere: false };
  if (stored.revision === plan.revision) return { session: stored, changedElsewhere: false };

  const planned = new Map(fresh.items.map((item) => [item.exerciseId, item]));
  const settled = settledItems(stored).flatMap((item) => {
    const match = planned.get(item.exerciseId);
    if (!match) return item.status === "done" ? [item] : [];
    planned.delete(item.exerciseId);
    return [{ ...match, status: item.status }];
  });
  return {
    session: { ...fresh, items: [...settled, ...planned.values()].slice(0, MAX_WORKOUT_EXERCISES) },
    changedElsewhere: true,
  };
}

const STATUSES: readonly unknown[] = ["todo", "done", "skipped"] satisfies SessionStatus[];

export function parseSession(text: string | null): WorkoutSession | null {
  let value: unknown;
  try {
    value = JSON.parse(text ?? "null");
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { version, workoutId, revision, items } = value as Record<string, unknown>;
  if (version !== STORAGE_VERSION || !isCanonicalUuid(workoutId) || !Array.isArray(items)) return null;
  if (!Number.isSafeInteger(revision) || (revision as number) < 1) return null;
  const entries = items as (Partial<SessionItem> | null)[];
  if (!entries.every((item) => typeof item === "object" && item !== null && STATUSES.includes(item.status)))
    return null;
  const parsed = (entries as SessionItem[]).map(({ exerciseId, sets, reps, status }) => ({
    exerciseId,
    sets,
    reps,
    status,
  }));
  if (!validateDraftItems(parsed)) return null;
  const session = { workoutId, revision: revision as number, items: parsed };
  return { ...session, items: [...settledItems(session), ...todoItems(session)] };
}

export function readSessionText(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function readSession(): WorkoutSession | null {
  return parseSession(readSessionText());
}

/** Returns false when the browser does not allow storage. The session then lives only until the page is gone. */
export function writeSession(session: WorkoutSession): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, ...session }));
    return true;
  } catch {
    return false;
  }
}

export function forgetSession(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without storage there is nothing to remove.
  }
  window.dispatchEvent(new Event(FORGOTTEN_EVENT));
}

/** Calls back when another tab changes the session, or when this page forgets it. */
export function watchSession(onChange: () => void): () => void {
  const listener = ({ key }: StorageEvent) => {
    if (key === STORAGE_KEY || key === null) onChange();
  };
  window.addEventListener("storage", listener);
  window.addEventListener(FORGOTTEN_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(FORGOTTEN_EVENT, onChange);
  };
}
