import { useMemo, type RefObject } from "react";
import { Plus } from "lucide-react";
import { useLocale } from "@/components/i18n";
import WorkoutCatalogueExerciseCard from "@/components/workouts/WorkoutCatalogueExerciseCard";
import type { AiWorkoutFeedbackControls } from "@/lib/ai-workout-feedback-client";
import {
  MAX_WORKOUT_EXERCISES,
  type CatalogueExercise,
  type ManualWorkoutDraftItem,
} from "@/lib/manual-workout-builder";
import {
  nextRecoveryOrder,
  orderRecoveryAwareCatalogue,
  type RecoveryAwareCatalogueExercise,
  type RecoveryOrder,
  type RecoveryState,
} from "@/lib/recovery-aware-catalogue";
import { cn } from "@/lib/utils";
import { splitBySimilarity } from "@/lib/similar-exercises";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";

interface Props {
  catalogue: CatalogueExercise[];
  filteredCatalogue: CatalogueExercise[];
  draft: ManualWorkoutDraftItem[];
  replacingIndex: number | null;
  pending: boolean;
  feedback?: AiWorkoutFeedbackControls;
  order: RecoveryOrder;
  onOrderChange: (order: RecoveryOrder) => void;
  onSelectExercise: (exerciseId: string) => void;
  onEditExercise: (exercise: CatalogueExercise, opener: HTMLElement) => void;
  onDeleteExercise: (exercise: CatalogueExercise, opener: HTMLElement) => void;
  createTriggerRef?: RefObject<HTMLButtonElement | null>;
  createNotice?: string | null;
  onCreateExercise: (initialName: string, opener: HTMLElement) => void;
  /** The search text, which becomes the first name of an exercise that the search did not find. */
  search?: string;
}

function isRecoveryAware(exercise: CatalogueExercise): exercise is RecoveryAwareCatalogueExercise {
  return "recovery" in exercise;
}

export default function WorkoutCataloguePanel({
  catalogue,
  filteredCatalogue,
  draft,
  replacingIndex,
  pending,
  feedback,
  order,
  onOrderChange,
  onSelectExercise,
  onEditExercise,
  onDeleteExercise,
  createTriggerRef,
  createNotice = null,
  onCreateExercise,
  search = "",
}: Props) {
  const text = workoutsMessages[useLocale()].catalogue;
  const selectedIds = useMemo(() => new Set(draft.map(({ exerciseId }) => exerciseId)), [draft]);
  const recoveryAvailable = catalogue.length > 0 && catalogue.every(isRecoveryAware);
  const recoveryCatalogue = useMemo(() => filteredCatalogue.filter(isRecoveryAware), [filteredCatalogue]);
  const ordered = useMemo(() => orderRecoveryAwareCatalogue(recoveryCatalogue, order), [recoveryCatalogue, order]);
  const target =
    replacingIndex === null ? undefined : catalogue.find(({ id }) => id === draft[replacingIndex]?.exerciseId);
  const groups = useMemo<
    { state: RecoveryState | "sameMuscles" | "otherMuscles" | null; exercises: CatalogueExercise[] }[]
  >(() => {
    if (target) {
      const { similar, others } = splitBySimilarity(
        (recoveryAvailable ? ordered : filteredCatalogue).filter(({ id }) => id !== target.id),
        target,
      );
      // The current one stays in the list, where it can be edited, but it is no suggestion.
      const current = filteredCatalogue.filter(({ id }) => id === target.id);
      return [
        { state: "sameMuscles" as const, exercises: [...similar, ...current] },
        { state: "otherMuscles" as const, exercises: others },
      ].filter(({ exercises }) => exercises.length > 0);
    }
    if (!recoveryAvailable || order === "not-sorted") return [{ state: null, exercises: filteredCatalogue }];
    const states: RecoveryState[] = order === "ready-first" ? ["ready", "recovering"] : ["recovering", "ready"];
    return states
      .map((state) => ({ state, exercises: ordered.filter((exercise) => exercise.recovery.state === state) }))
      .filter(({ exercises }) => exercises.length > 0);
  }, [filteredCatalogue, order, ordered, recoveryAvailable, target]);

  return (
    <section>
      <div className="mt-1 flex flex-wrap gap-x-5">
        {recoveryAvailable && (
          <button
            type="button"
            aria-label={text.sortHint[order]}
            onClick={() => {
              onOrderChange(nextRecoveryOrder(order));
            }}
            className="press text-primary inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-medium disabled:cursor-not-allowed disabled:opacity-45"
          >
            {text.sort[order]}
          </button>
        )}
        <button
          ref={createTriggerRef}
          type="button"
          disabled={pending}
          onClick={(event) => {
            onCreateExercise("", event.currentTarget);
          }}
          className="press text-primary inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-medium disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Plus aria-hidden="true" className="size-4" /> {text.createExercise}
        </button>
      </div>
      <p
        className={cn("text-muted-foreground text-sm", filteredCatalogue.length === catalogue.length && "sr-only")}
        role="status"
      >
        {text.shown(filteredCatalogue.length, catalogue.length)}
      </p>
      {createNotice && (
        <p
          role="alert"
          className="border-caution/35 bg-caution/10 text-caution mt-3 rounded-xl border px-4 py-3 text-sm wrap-break-word"
        >
          {createNotice}
        </p>
      )}
      <div className="mt-3 space-y-5" aria-label={text.listLabel}>
        {groups.map(({ state, exercises }) => (
          <div key={state ?? "all"}>
            {state && (
              <h3 className="text-muted-foreground text-sm">
                {state === "ready" || state === "recovering" ? text.groups[state] : text[state]}
              </h3>
            )}
            <ul>
              {exercises.map((exercise) => {
                const selected = selectedIds.has(exercise.id);
                const replacing = replacingIndex !== null;
                const selectedElsewhere = selected && draft[replacingIndex ?? -1]?.exerciseId !== exercise.id;
                const current = replacing && draft[replacingIndex]?.exerciseId === exercise.id;
                const actionLabel = replacing ? (current ? "Current" : "Replace") : selected ? "Added" : "Add";
                return (
                  <WorkoutCatalogueExerciseCard
                    key={exercise.id}
                    exercise={exercise}
                    recovery={isRecoveryAware(exercise) ? exercise.recovery : null}
                    pending={pending}
                    disabled={
                      replacing ? selectedElsewhere || current : selected || draft.length >= MAX_WORKOUT_EXERCISES
                    }
                    actionLabel={actionLabel}
                    feedback={
                      feedback
                        ? {
                            preference: feedback.preferences[exercise.id] ?? "neutral",
                            onPreferenceChange: (preference) => {
                              feedback.onPreferenceChange(exercise.id, preference);
                            },
                          }
                        : undefined
                    }
                    onSelect={() => {
                      onSelectExercise(exercise.id);
                    }}
                    onEdit={(opener) => {
                      onEditExercise(exercise, opener);
                    }}
                    onDelete={(opener) => {
                      onDeleteExercise(exercise, opener);
                    }}
                  />
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {filteredCatalogue.length === 0 && (
        <div className="py-8 text-center">
          <p className="text-muted-foreground">{text.noMatches}</p>
          <button
            type="button"
            disabled={pending}
            onClick={(event) => {
              onCreateExercise(search.trim(), event.currentTarget);
            }}
            className="bg-primary text-primary-foreground mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus aria-hidden="true" className="size-4" /> {text.createExercise}
          </button>
        </div>
      )}
    </section>
  );
}
