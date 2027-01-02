import { memo } from "react";
import { useLocale } from "@/components/i18n";
import { dateFormatter } from "@/lib/i18n/format";
import { getMuscleLabel } from "@/lib/i18n/labels";
import type { Locale } from "@/lib/i18n/locale";
import { commonMessages } from "@/lib/i18n/messages/common";
import { historyMessages } from "@/lib/i18n/messages/history";
import type { CompletedWorkoutHistoryEntry, MuscleOption } from "@/lib/workout-history-client";

interface Props {
  entry: CompletedWorkoutHistoryEntry;
  expanded: boolean;
  onToggle: (id: string) => void;
}

function involvedMuscles(entry: CompletedWorkoutHistoryEntry, locale: Locale): MuscleOption[] {
  const muscles = new Map<string, string>();
  entry.exercises.forEach((exercise) => {
    exercise.muscles.forEach((muscle) => muscles.set(muscle.code, getMuscleLabel(locale, muscle.code, muscle.name)));
  });
  return [...muscles.entries()]
    .map(([code, name]) => ({ code, name }))
    .sort((left, right) => left.name.localeCompare(right.name, locale));
}

// All entries share one formatter per language. The fixed time zone keeps the text equal on the server and in every
// browser.
const completionOptions: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
  hourCycle: "h23",
};
const completionFormats: Record<Locale, Intl.DateTimeFormat> = {
  en: dateFormatter("en", completionOptions),
  pl: dateFormatter("pl", completionOptions),
};

function formatCompletion(value: string, locale: Locale): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return historyMessages[locale].entry.completionTimeUnavailable;
  return completionFormats[locale].format(date);
}

// Without memo, each click on the page renders every loaded entry again.
export const WorkoutHistoryEntry = memo(function WorkoutHistoryEntry({ entry, expanded, onToggle }: Props) {
  const detailId = `history-detail-${entry.id}`;
  const locale = useLocale();
  const text = historyMessages[locale].entry;
  const muscles = involvedMuscles(entry, locale);
  return (
    <li className="border-border bg-background/60 min-w-0 rounded-xl border p-4">
      <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-foreground font-semibold break-words">{text.title[entry.origin]}</p>
          <time className="text-muted-foreground mt-1 block text-sm" dateTime={entry.completedAt}>
            {text.completed(formatCompletion(entry.completedAt, locale))}
          </time>
          <p className="text-muted-foreground mt-2 text-sm">{text.exerciseCount(entry.exercises.length)}</p>
          {muscles.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2" aria-label={text.involvedMusclesLabel}>
              {muscles.map((muscle) => (
                <li key={muscle.code} className="bg-primary/12 text-primary rounded-full px-2.5 py-1 text-xs">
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
          className="border-border text-foreground hover:bg-muted focus-visible:outline-ring inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {expanded ? text.hideDetails : text.showDetails}
        </button>
      </div>

      {expanded && (
        <div id={detailId} className="border-border mt-4 border-t pt-4">
          <p className="text-muted-foreground text-sm">
            {text.originAndCreated[entry.origin]}{" "}
            <time dateTime={entry.createdAt}>{formatCompletion(entry.createdAt, locale)}</time>
          </p>
          <ol className="mt-4 space-y-3" aria-label={text.prescriptionLabel[entry.origin]}>
            {entry.exercises.map((exercise) => (
              <li key={exercise.exerciseId} className="bg-card min-w-0 rounded-lg p-3">
                <p className="text-foreground font-semibold break-words">
                  {exercise.position + 1}. {exercise.name}
                </p>
                <p className="text-muted-foreground mt-1 text-sm">{text.prescription(exercise.sets, exercise.reps)}</p>
                <ul className="mt-2 flex flex-wrap gap-2" aria-label={text.muscleRolesLabel(exercise.name)}>
                  {exercise.muscles.map((muscle) => (
                    <li
                      key={`${muscle.code}-${muscle.role}`}
                      className="bg-background text-muted-foreground rounded-full px-2 py-1 text-xs"
                    >
                      {getMuscleLabel(locale, muscle.code, muscle.name)} ·{" "}
                      {commonMessages[locale].muscleRoles[muscle.role]}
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
