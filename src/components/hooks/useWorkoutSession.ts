import { useEffect, useState, useSyncExternalStore } from "react";
import { clearClientToastStatus } from "@/lib/toast-notifications";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";
import { readSession, reconcileSession, watchSession, writeSession, type WorkoutSession } from "@/lib/workout-session";

const neverChanges = () => () => undefined;

/** The workout in progress, saved on the device after each change. */
export function useWorkoutSession(plan: CurrentPlannedWorkout) {
  // The server does not know the progress, so the page shows nothing that could jump until the browser has read it.
  const ready = useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
  const [state, setState] = useState(() =>
    reconcileSession(typeof window === "undefined" ? null : readSession(), plan),
  );
  const { session, changedElsewhere } = state;
  const [stored, setStored] = useState(() => typeof window === "undefined" || writeSession(session));

  function show(next: typeof state) {
    setState(next);
    setStored(writeSession(next.session));
  }

  useEffect(() => {
    // "Your workout was saved" is old news when the workout has started.
    clearClientToastStatus();
  }, []);

  useEffect(
    () =>
      watchSession(() => {
        const other = readSession();
        if (other?.workoutId === plan.id) setState({ session: other, changedElsewhere: false });
      }),
    [plan.id],
  );

  return {
    ready,
    session,
    stored,
    changedElsewhere,
    update: (next: WorkoutSession) => {
      show({ session: next, changedElsewhere: false });
    },
    /** Takes over a plan that changed elsewhere, and keeps what was trained. */
    follow: (latest: CurrentPlannedWorkout) => {
      show(reconcileSession(session, latest));
    },
  };
}
