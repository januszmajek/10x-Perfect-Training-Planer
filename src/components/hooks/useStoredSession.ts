import { useMemo, useSyncExternalStore } from "react";
import { parseSession, readSessionText, watchSession, type WorkoutSession } from "@/lib/workout-session";

/** The workout in progress on this device, if it belongs to the given plan. */
export function useStoredSession(workoutId: string): WorkoutSession | null {
  const text = useSyncExternalStore(watchSession, readSessionText, () => null);
  return useMemo(() => {
    const session = parseSession(text);
    return session?.workoutId === workoutId ? session : null;
  }, [text, workoutId]);
}
