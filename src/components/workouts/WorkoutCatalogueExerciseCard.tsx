import { Check, Heart, Pencil, Plus, Replace, ThumbsDown, Trash2 } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { getMuscleLabel } from "@/lib/i18n/labels";
import { commonMessages } from "@/lib/i18n/messages/common";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import type { AiWorkoutPreferenceState } from "@/lib/ai-workout-feedback-client";
import type { CatalogueExercise } from "@/lib/manual-workout-builder";
import type { RecoveryAwareCatalogueExercise } from "@/lib/recovery-aware-catalogue";
import { cn } from "@/lib/utils";

interface Props {
  exercise: CatalogueExercise;
  recovery: RecoveryAwareCatalogueExercise["recovery"] | null;
  pending: boolean;
  disabled: boolean;
  actionLabel: "Add" | "Added" | "Replace" | "Current";
  feedback?: {
    preference: AiWorkoutPreferenceState;
    onPreferenceChange: (preference: Exclude<AiWorkoutPreferenceState, "neutral">) => void;
  };
  onSelect: () => void;
  /** Only a custom exercise shows these actions. */
  onEdit: (opener: HTMLElement) => void;
  onDelete: (opener: HTMLElement) => void;
}

function remainingHours(milliseconds: number): number {
  return Math.max(1, Math.ceil(milliseconds / (60 * 60 * 1000)));
}

export default function WorkoutCatalogueExerciseCard({
  exercise,
  recovery,
  pending,
  disabled,
  actionLabel,
  feedback,
  onSelect,
  onEdit,
  onDelete,
}: Props) {
  const locale = useLocale();
  const text = workoutsMessages[locale].card;
  const recoveringMuscles = new Map(recovery?.recoveringMuscles.map((muscle) => [muscle.code, muscle]));
  const chosen = actionLabel === "Added" || actionLabel === "Current";
  const quiet =
    "press inline-flex size-11 items-center justify-center rounded-full text-muted-foreground disabled:cursor-not-allowed disabled:opacity-45";

  return (
    <li className="catalogue-row border-border border-b py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg leading-snug font-medium wrap-break-word">{exercise.name}</h3>
          <p className="text-muted-foreground mt-0.5 text-sm">
            {commonMessages[locale].equipment[exercise.equipment]}
            {exercise.isCustom && (
              <>
                {" · "}
                <span className="text-primary">{text.custom}</span>
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          disabled={pending || disabled}
          onClick={onSelect}
          aria-label={text.actions[actionLabel](exercise.name)}
          title={text.actions[actionLabel](exercise.name)}
          className={cn(
            "press inline-flex size-11 shrink-0 items-center justify-center rounded-full disabled:cursor-not-allowed",
            chosen ? "text-primary" : "bg-secondary text-foreground disabled:opacity-45",
          )}
        >
          {chosen ? (
            <Check aria-hidden="true" className="size-5" />
          ) : actionLabel === "Replace" ? (
            <Replace aria-hidden="true" className="size-5" />
          ) : (
            <Plus aria-hidden="true" className="size-5" />
          )}
        </button>
      </div>
      <div className="flex min-h-11 items-center justify-between gap-2">
        {exercise.muscles.length > 0 && (
          <ul
            className="text-muted-foreground flex min-w-0 flex-wrap gap-x-2.5 text-sm"
            aria-label={text.muscleGroups(exercise.name)}
          >
            {exercise.muscles.map((muscle) => {
              const recoveryContext = muscle.role === "primary" ? recoveringMuscles.get(muscle.code) : undefined;
              const hours = recoveryContext && remainingHours(recoveryContext.remainingMilliseconds);
              return (
                <li
                  key={`${muscle.code}-${muscle.role}`}
                  className={cn(recoveryContext && "text-caution", muscle.role === "secondary" && "sr-only")}
                >
                  {getMuscleLabel(locale, muscle.code, muscle.name)}
                  {hours !== undefined && (
                    <>
                      <span aria-hidden="true"> {text.remainingHours(hours)}</span>
                      <span className="sr-only"> {text.recoveryRemaining(hours)}</span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <div className="ml-auto flex shrink-0">
          {exercise.isCustom && (
            <>
              <button
                type="button"
                aria-label={text.edit(exercise.name)}
                title={text.edit(exercise.name)}
                data-edit-exercise={exercise.id}
                disabled={pending}
                onClick={(event) => {
                  onEdit(event.currentTarget);
                }}
                className={quiet}
              >
                <Pencil aria-hidden="true" className="size-4" />
              </button>
              <button
                type="button"
                aria-label={text.delete(exercise.name)}
                title={text.delete(exercise.name)}
                disabled={pending}
                onClick={(event) => {
                  onDelete(event.currentTarget);
                }}
                className={quiet}
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
            </>
          )}
          {feedback && (
            <div className="flex" role="group" aria-label={text.preferenceGroup(exercise.name)}>
              <button
                type="button"
                aria-label={text.like(exercise.name)}
                aria-pressed={feedback.preference === "liked"}
                title={text.likeTitle}
                disabled={pending}
                onClick={() => {
                  feedback.onPreferenceChange("liked");
                }}
                className={cn(quiet, "aria-pressed:text-primary")}
              >
                <Heart
                  aria-hidden="true"
                  className="size-4"
                  fill={feedback.preference === "liked" ? "currentColor" : "none"}
                />
              </button>
              <button
                type="button"
                aria-label={text.dontRecommend(exercise.name)}
                aria-pressed={feedback.preference === "dont_suggest"}
                title={text.dontRecommendTitle}
                disabled={pending}
                onClick={() => {
                  feedback.onPreferenceChange("dont_suggest");
                }}
                className={cn(quiet, "aria-pressed:text-destructive")}
              >
                <ThumbsDown
                  aria-hidden="true"
                  className="size-4"
                  fill={feedback.preference === "dont_suggest" ? "currentColor" : "none"}
                />
              </button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
