import { Check, Heart, Pencil, Plus, ThumbsDown, Trash2 } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { getMuscleLabel } from "@/lib/i18n/labels";
import { commonMessages } from "@/lib/i18n/messages/common";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import type { AiWorkoutPreferenceState } from "@/lib/ai-workout-feedback-client";
import type { CatalogueExercise } from "@/lib/manual-workout-builder";
import type { RecoveryAwareCatalogueExercise } from "@/lib/recovery-aware-catalogue";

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
  const isRecovering = recovery?.state === "recovering";
  const border = isRecovering ? "border-amber-300/30" : "border-white/10";

  return (
    <li className={`rounded-xl border ${border} bg-black/15 p-4`}>
      <div className="flex min-w-0 flex-col gap-3">
        <div className="w-full min-w-0">
          <h3 className="font-semibold wrap-break-word text-white">{exercise.name}</h3>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-purple-200 uppercase">
            {commonMessages[locale].equipment[exercise.equipment]}
            {exercise.isCustom && (
              <span className="rounded-full border border-emerald-300/40 px-2 py-0.5 font-semibold text-emerald-200">
                {text.custom}
              </span>
            )}
          </p>
          {exercise.muscles.length > 0 && (
            <ul className="mt-3 flex w-full flex-wrap gap-2" aria-label={text.muscleGroups(exercise.name)}>
              {exercise.muscles.map((muscle) => {
                const recoveryContext = muscle.role === "primary" ? recoveringMuscles.get(muscle.code) : undefined;
                return (
                  <li
                    key={`${muscle.code}-${muscle.role}`}
                    className={`rounded-full px-2.5 py-1 text-xs ${recoveryContext ? "bg-amber-400/15 text-amber-100" : "bg-purple-500/15 text-purple-100"}`}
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
        </div>
        <div className="flex shrink-0 flex-wrap gap-1.5">
          <button
            type="button"
            disabled={pending || disabled}
            onClick={onSelect}
            aria-label={text.actions[actionLabel](exercise.name)}
            title={text.actions[actionLabel](exercise.name)}
            className="inline-flex size-10 items-center justify-center rounded-lg border border-white/20 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            {actionLabel === "Current" ? (
              <Check aria-hidden="true" className="size-4" />
            ) : (
              <Plus aria-hidden="true" className="size-4" />
            )}
          </button>
          {feedback && (
            <div className="flex gap-1.5" role="group" aria-label={text.preferenceGroup(exercise.name)}>
              <button
                type="button"
                aria-label={text.like(exercise.name)}
                aria-pressed={feedback.preference === "liked"}
                title={text.likeTitle}
                disabled={pending}
                onClick={() => {
                  feedback.onPreferenceChange("liked");
                }}
                className="inline-flex size-10 items-center justify-center rounded-lg border border-white/20 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-45"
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
                className="inline-flex size-10 items-center justify-center rounded-lg border border-white/20 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ThumbsDown
                  aria-hidden="true"
                  className="size-4"
                  fill={feedback.preference === "dont_suggest" ? "currentColor" : "none"}
                />
              </button>
            </div>
          )}
          {exercise.isCustom && (
            <div className="ml-auto flex gap-1.5">
              <button
                type="button"
                aria-label={text.edit(exercise.name)}
                title={text.edit(exercise.name)}
                data-edit-exercise={exercise.id}
                disabled={pending}
                onClick={(event) => {
                  onEdit(event.currentTarget);
                }}
                className="inline-flex size-10 items-center justify-center rounded-lg border border-white/20 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-45"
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
                className="inline-flex size-10 items-center justify-center rounded-lg border border-white/20 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
