import { Heart, Pencil, Plus, Replace, ThumbsDown, Trash2 } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { getMuscleLabel } from "@/lib/i18n/labels";
import { commonMessages } from "@/lib/i18n/messages/common";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import { cn } from "@/lib/utils";
import type { AiWorkoutPreferenceState } from "@/lib/ai-workout-feedback-client";
import type { CatalogueExercise } from "@/lib/manual-workout-builder";
import type { RecoveryAwareCatalogueExercise } from "@/lib/recovery-aware-catalogue";

interface Props {
  exercise: CatalogueExercise;
  recovery: RecoveryAwareCatalogueExercise["recovery"] | null;
  pending: boolean;
  disabled: boolean;
  /** The place of the exercise in the line-up. */
  laneNumber?: number;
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

const iconButton =
  "press inline-flex size-11 items-center justify-center rounded-sm hover:bg-sheet focus-visible:outline-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-45";

function remainingHours(milliseconds: number): number {
  return Math.max(1, Math.ceil(milliseconds / (60 * 60 * 1000)));
}

export default function WorkoutCatalogueExerciseCard({
  exercise,
  recovery,
  pending,
  disabled,
  laneNumber,
  actionLabel,
  feedback,
  onSelect,
  onEdit,
  onDelete,
}: Props) {
  const locale = useLocale();
  const text = workoutsMessages[locale].card;
  const recoveringMuscles = new Map(recovery?.recoveringMuscles.map((muscle) => [muscle.code, muscle]));
  return (
    <li className="border-ink/20 flex items-start gap-1 border-t py-2.5 pl-3 first:border-t-0 sm:pl-4">
      <div className="min-w-0 flex-1 self-center">
        <h3 className="type-name text-lg">{exercise.name}</h3>
        <p className="text-ink/75 mt-0.5 text-sm leading-snug">
          {commonMessages[locale].equipment[exercise.equipment]}
          {exercise.isCustom && <span className="text-ink ml-1.5 font-bold">{text.custom}</span>}
        </p>
        {exercise.muscles.length > 0 && (
          <ul className="flex flex-wrap gap-x-2 text-sm leading-snug" aria-label={text.muscleGroups(exercise.name)}>
            {exercise.muscles.map((muscle) => {
              const recoveryContext = muscle.role === "primary" ? recoveringMuscles.get(muscle.code) : undefined;
              return (
                <li
                  key={`${muscle.code}-${muscle.role}`}
                  className={cn(
                    muscle.role === "primary" ? "font-semibold" : "text-ink/75",
                    recoveryContext && "text-track-deep font-bold",
                  )}
                >
                  {getMuscleLabel(locale, muscle.code, muscle.name)}
                  {recoveryContext && (
                    <>
                      <span aria-hidden="true">
                        {" "}
                        {text.remainingHours(remainingHours(recoveryContext.remainingMilliseconds))}
                      </span>
                      <span className="sr-only">
                        {" "}
                        {text.recoveryRemaining(remainingHours(recoveryContext.remainingMilliseconds))}
                      </span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {exercise.isCustom && (
          <div className="-ml-3 flex">
            <button
              type="button"
              aria-label={text.edit(exercise.name)}
              title={text.edit(exercise.name)}
              data-edit-exercise={exercise.id}
              disabled={pending}
              onClick={(event) => {
                onEdit(event.currentTarget);
              }}
              className={iconButton}
            >
              <Pencil aria-hidden="true" className="size-5" />
            </button>
            <button
              type="button"
              aria-label={text.delete(exercise.name)}
              title={text.delete(exercise.name)}
              disabled={pending}
              onClick={(event) => {
                onDelete(event.currentTarget);
              }}
              className={iconButton}
            >
              <Trash2 aria-hidden="true" className="size-5" />
            </button>
          </div>
        )}
      </div>
      {feedback && (
        <div className="flex shrink-0" role="group" aria-label={text.preferenceGroup(exercise.name)}>
          <button
            type="button"
            aria-label={text.like(exercise.name)}
            aria-pressed={feedback.preference === "liked"}
            title={text.likeTitle}
            disabled={pending}
            onClick={() => {
              feedback.onPreferenceChange("liked");
            }}
            className={iconButton}
          >
            <Heart
              aria-hidden="true"
              className="size-5"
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
            className={iconButton}
          >
            <ThumbsDown
              aria-hidden="true"
              className="size-5"
              fill={feedback.preference === "dont_suggest" ? "currentColor" : "none"}
            />
          </button>
        </div>
      )}
      <button
        type="button"
        disabled={pending || disabled}
        onClick={onSelect}
        data-takeoff={exercise.id}
        aria-label={text.actions[actionLabel](exercise.name)}
        title={text.actions[actionLabel](exercise.name)}
        className={cn(
          "press focus-visible:outline-ink mr-2 inline-flex size-12 shrink-0 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed sm:mr-3",
          laneNumber === undefined ? "bg-ink hover:bg-ink/85 text-white disabled:opacity-45" : "bg-track text-white",
        )}
      >
        {laneNumber !== undefined ? (
          <span aria-hidden="true" className="type-numeral text-2xl">
            {laneNumber}
          </span>
        ) : actionLabel === "Replace" ? (
          <Replace aria-hidden="true" className="size-5" />
        ) : (
          <Plus aria-hidden="true" className="size-6" strokeWidth={3} />
        )}
      </button>
    </li>
  );
}
