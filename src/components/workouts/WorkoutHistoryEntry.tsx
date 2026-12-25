import { memo } from "react";
import type { CompletedWorkoutHistoryEntry, MuscleOption } from "@/lib/workout-history-client";

interface Props {
  entry: CompletedWorkoutHistoryEntry;
  expanded: boolean;
  onToggle: (id: string) => void;
}

function involvedMuscles(entry: CompletedWorkoutHistoryEntry): MuscleOption[] {
  const muscles = new Map<string, string>();
  entry.exercises.forEach((exercise) => {
    exercise.muscles.forEach((muscle) => muscles.set(muscle.code, muscle.name));
  });
  return [...muscles.entries()]
    .map(([code, name]) => ({ code, name }))
    .sort((left, right) => left.name.localeCompare(right.name));
}

// Creating a formatter is slow, so all entries share one. The fixed locale and time zone keep the text equal on the
// server and in every browser.
const completionFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
  hourCycle: "h23",
});

function formatCompletion(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Completion time unavailable";
  return completionFormat.format(date);
}

// Without memo, each click on the page renders every loaded entry again.
export const WorkoutHistoryEntry = memo(function WorkoutHistoryEntry({ entry, expanded, onToggle }: Props) {
  const detailId = `history-detail-${entry.id}`;
  const muscles = involvedMuscles(entry);
  return (
    <li className="min-w-0 rounded-xl border border-white/10 bg-black/15 p-4">
      <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-semibold break-words text-white">
            {entry.origin === "ai" ? "AI workout" : "Manual workout"}
          </p>
          <time className="mt-1 block text-sm text-blue-100/65" dateTime={entry.completedAt}>
            Completed {formatCompletion(entry.completedAt)}
          </time>
          <p className="mt-2 text-sm text-blue-100/70">
            {entry.exercises.length} {entry.exercises.length === 1 ? "exercise" : "exercises"}
          </p>
          {muscles.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label="Involved muscle groups">
              {muscles.map((muscle) => (
                <li key={muscle.code} className="rounded-full bg-purple-500/15 px-2.5 py-1 text-xs text-purple-100">
                  {muscle.name}
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={detailId}
          onClick={() => {
            onToggle(entry.id);
          }}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-blue-50 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300"
        >
          {expanded ? "Hide details" : "Show details"}
        </button>
      </div>

      {expanded && (
        <div id={detailId} className="mt-4 border-t border-white/10 pt-4">
          <p className="text-sm text-blue-100/65">
            Origin: {entry.origin === "ai" ? "AI-generated" : "Manual"} · Created{" "}
            <time dateTime={entry.createdAt}>{formatCompletion(entry.createdAt)}</time>
          </p>
          <ol className="mt-4 space-y-3" aria-label={`${entry.origin === "ai" ? "AI" : "Manual"} workout prescription`}>
            {entry.exercises.map((exercise) => (
              <li key={exercise.exerciseId} className="min-w-0 rounded-lg bg-white/5 p-3">
                <p className="font-semibold break-words text-white">
                  {exercise.position + 1}. {exercise.name}
                </p>
                <p className="mt-1 text-sm text-blue-100/70">
                  {exercise.sets} {exercise.sets === 1 ? "set" : "sets"} × {exercise.reps}{" "}
                  {exercise.reps === 1 ? "rep" : "reps"}
                </p>
                <ul className="mt-2 flex flex-wrap gap-2" aria-label={`${exercise.name} muscle roles`}>
                  {exercise.muscles.map((muscle) => (
                    <li
                      key={`${muscle.code}-${muscle.role}`}
                      className="rounded-full bg-slate-950/60 px-2 py-1 text-xs text-blue-100/75"
                    >
                      {muscle.name} · {muscle.role}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  );
});
