import { useEffect, useState, useSyncExternalStore } from "react";
import {
  AI_WORKOUT_FEEDBACK_VERSION,
  saveAiWorkoutPreference,
  type AiExercisePreference,
} from "@/lib/ai-workout-feedback-client";
import {
  createAiWorkoutPreferenceQueue,
  type AiWorkoutPreferenceQueue,
  type AiWorkoutPreferenceSnapshot,
} from "@/lib/ai-workout-preference-queue";

export function useAiWorkoutPreferences(
  initialPreferences: Record<string, Exclude<AiExercisePreference, null>> | null,
): AiWorkoutPreferenceSnapshot & { queue: AiWorkoutPreferenceQueue } {
  const [queue] = useState(() =>
    createAiWorkoutPreferenceQueue(initialPreferences ?? {}, (exerciseId, preference) =>
      saveAiWorkoutPreference({ version: AI_WORKOUT_FEEDBACK_VERSION, exerciseId, preference }),
    ),
  );
  const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);

  // A view-transition navigation only unmounts the island: the queue goes on in order, and a full page change during
  // that time must still send what is held.
  useEffect(() => {
    const onPageHide = () => {
      queue.flush();
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      void queue.whenSettled().then(() => {
        window.removeEventListener("pagehide", onPageHide);
      });
    };
  }, [queue]);

  return { ...snapshot, queue };
}
