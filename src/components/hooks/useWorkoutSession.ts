import { useState, useSyncExternalStore } from "react";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";
import {
  createSession,
  forgetOldSessions,
  forgetSession,
  readSession,
  reconcileSession,
  writeSession,
  type WorkoutSession,
} from "@/lib/workout-session";

interface Snapshot {
  session: WorkoutSession | null;
  /** The plan changed on another device while the workout was in progress. */
  changedElsewhere: boolean;
  /** False when the browser did not store the last change. */
  stored: boolean;
}

const EMPTY: Snapshot = { session: null, changedElsewhere: false, stored: true };

function createStore(plan: CurrentPlannedWorkout, knownExerciseIds: ReadonlySet<string>) {
  const listeners = new Set<() => void>();
  let snapshot: Snapshot | null = null;

  function load(): Snapshot {
    const saved = readSession(plan.id);
    if (!saved) return EMPTY;
    const { session, result } = reconcileSession(saved, plan, knownExerciseIds);
    return { session, changedElsewhere: result === "changed", stored: true };
  }

  function publish(next: Snapshot) {
    snapshot = next;
    for (const listener of listeners) listener();
  }

  return {
    // The first read is after the hydration, so the server and the browser render the same first frame.
    getSnapshot: () => (snapshot ??= load()),
    subscribe: (listener: () => void) => {
      // Another tab can show the same workout. The last change wins in both.
      const reload = ({ key }: StorageEvent) => {
        if (key !== null && !key.endsWith(plan.id)) return;
        snapshot = load();
        listener();
      };
      listeners.add(listener);
      window.addEventListener("storage", reload);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", reload);
      };
    },
    update: (change: (session: WorkoutSession) => Partial<WorkoutSession>) => {
      const current = (snapshot ??= load());
      const base = current.session ?? createSession(plan, Date.now());
      const session = { ...base, ...change(base), updatedAt: Date.now() };
      publish({ ...current, session, stored: writeSession(session) });
    },
    clear: () => {
      forgetSession(plan.id);
      publish(EMPTY);
    },
    start: () => {
      forgetOldSessions(Date.now());
      const session = createSession(plan, Date.now());
      publish({ session, changedElsewhere: false, stored: writeSession(session) });
    },
  };
}

/** The workout in progress of this plan. `session` is null until the user starts. */
export function useWorkoutSession(plan: CurrentPlannedWorkout, knownExerciseIds: ReadonlySet<string>) {
  const [store] = useState(() => createStore(plan, knownExerciseIds));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, () => EMPTY);
  return { ...snapshot, start: store.start, update: store.update, clear: store.clear };
}
