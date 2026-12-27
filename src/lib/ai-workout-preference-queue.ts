import type { AiExercisePreference, AiWorkoutPreferenceState } from "./ai-workout-feedback-client.ts";

/** Different exercises save at the same time, but leave browser connections free for other requests. */
export const MAX_PARALLEL_PREFERENCE_SAVES = 4;

type SelectablePreference = Exclude<AiExercisePreference, null>;
type SavePreference = (
  exerciseId: string,
  preference: AiExercisePreference,
) => Promise<AiExercisePreference | undefined>;

export interface AiWorkoutPreferenceSnapshot {
  /** What the user sees: the last tap, or the confirmed value after a failed save. */
  preferences: Readonly<Record<string, AiWorkoutPreferenceState>>;
  /** Exercises whose last save failed and that the user has not tapped again. */
  failedExerciseIds: ReadonlySet<string>;
  failureCount: number;
}

export interface AiWorkoutPreferenceQueue {
  getSnapshot: () => AiWorkoutPreferenceSnapshot;
  subscribe: (listener: () => void) => () => void;
  toggle: (exerciseId: string, preference: SelectablePreference) => void;
  dismissFailures: () => void;
  /** Waits until nothing is left to save. Resolves to false when a save failed during the wait. */
  whenSettled: () => Promise<boolean>;
  /** Sends every held save at once, because the page can disappear before an earlier answer arrives. */
  flush: () => void;
}

interface Entry {
  wanted: AiWorkoutPreferenceState;
  confirmed: AiWorkoutPreferenceState;
  confirmedSequence: number;
  sent: AiWorkoutPreferenceState | null;
  sentSequence: number;
  inFlight: number;
  /** The user tapped after the last save was sent. */
  dirty: boolean;
  /** The database can still have stored a failed save, so the next choice is always sent. */
  lastSaveFailed: boolean;
}

/**
 * Shows each choice at once and saves it in the background. One exercise has one save in flight, so its saves keep
 * their order; taps during that save collapse into one more save of the last choice.
 */
export function createAiWorkoutPreferenceQueue(
  initialPreferences: Readonly<Record<string, SelectablePreference>>,
  save: SavePreference,
): AiWorkoutPreferenceQueue {
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  let settledCallbacks: (() => void)[] = [];
  let active = 0;
  let snapshot: AiWorkoutPreferenceSnapshot = {
    preferences: initialPreferences,
    failedExerciseIds: new Set(),
    failureCount: 0,
  };

  function publish(next: AiWorkoutPreferenceSnapshot) {
    snapshot = next;
    listeners.forEach((listener) => {
      listener();
    });
  }

  function withoutFailure(exerciseId: string): ReadonlySet<string> {
    return new Set([...snapshot.failedExerciseIds].filter((id) => id !== exerciseId));
  }

  function needsSave(entry: Entry): boolean {
    if (!entry.dirty) return false;
    return entry.inFlight > 0 ? entry.wanted !== entry.sent : entry.wanted !== entry.confirmed || entry.lastSaveFailed;
  }

  async function send(exerciseId: string, entry: Entry) {
    const value = entry.wanted;
    const sequence = ++entry.sentSequence;
    entry.sent = value;
    entry.dirty = false;
    entry.inFlight += 1;
    active += 1;
    const requested = value === "neutral" ? null : value;
    let succeeded = false;
    try {
      succeeded = (await save(exerciseId, requested)) === requested;
    } catch {
      succeeded = false;
    }
    entry.inFlight -= 1;
    active -= 1;

    if (sequence === entry.sentSequence) entry.lastSaveFailed = !succeeded;
    if (succeeded && sequence > entry.confirmedSequence) {
      entry.confirmed = value;
      entry.confirmedSequence = sequence;
    }

    if (entry.inFlight === 0 && entry.lastSaveFailed && !needsSave(entry)) {
      entry.wanted = entry.confirmed;
      publish({
        preferences: { ...snapshot.preferences, [exerciseId]: entry.confirmed },
        failedExerciseIds: new Set([...snapshot.failedExerciseIds, exerciseId]),
        failureCount: snapshot.failureCount + 1,
      });
    }
    sendWaiting();
  }

  function sendWaiting() {
    for (const [exerciseId, entry] of entries) {
      if (active >= MAX_PARALLEL_PREFERENCE_SAVES) return;
      if (entry.inFlight === 0 && needsSave(entry)) void send(exerciseId, entry);
    }
    if (active > 0) return;
    const callbacks = settledCallbacks;
    settledCallbacks = [];
    callbacks.forEach((callback) => {
      callback();
    });
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    toggle(exerciseId, preference) {
      let entry = entries.get(exerciseId);
      if (!entry) {
        const confirmed = snapshot.preferences[exerciseId] ?? "neutral";
        entry = {
          wanted: confirmed,
          confirmed,
          confirmedSequence: 0,
          sent: null,
          sentSequence: 0,
          inFlight: 0,
          dirty: false,
          lastSaveFailed: false,
        };
        entries.set(exerciseId, entry);
      }
      entry.wanted = entry.wanted === preference ? "neutral" : preference;
      entry.dirty = true;
      publish({
        ...snapshot,
        preferences: { ...snapshot.preferences, [exerciseId]: entry.wanted },
        failedExerciseIds: withoutFailure(exerciseId),
      });
      sendWaiting();
    },
    dismissFailures() {
      if (snapshot.failedExerciseIds.size > 0) publish({ ...snapshot, failedExerciseIds: new Set() });
    },
    whenSettled() {
      if (active === 0) return Promise.resolve(true);
      const failuresBefore = snapshot.failureCount;
      return new Promise((resolve) => {
        settledCallbacks.push(() => {
          resolve(snapshot.failureCount === failuresBefore);
        });
      });
    },
    flush() {
      entries.forEach((entry, exerciseId) => {
        if (needsSave(entry)) void send(exerciseId, entry);
      });
    },
  };
}
