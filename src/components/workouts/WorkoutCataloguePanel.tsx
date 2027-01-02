import { useMemo, type RefObject } from "react";
import { Dumbbell, Plus, SlidersHorizontal } from "lucide-react";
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
import { boardMessages } from "@/lib/i18n/messages/board";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";

interface Props {
  catalogue: CatalogueExercise[];
  filteredCatalogue: CatalogueExercise[];
  draft: ManualWorkoutDraftItem[];
  replacingIndex: number | null;
  pending: boolean;
  feedback?: AiWorkoutFeedbackControls;
  order: RecoveryOrder;
  filterTriggerRef: RefObject<HTMLButtonElement | null>;
  onOpenFilters: () => void;
  onOrderChange: (order: RecoveryOrder) => void;
  onSelectExercise: (exerciseId: string) => void;
  onEditExercise: (exercise: CatalogueExercise, opener: HTMLElement) => void;
  onDeleteExercise: (exercise: CatalogueExercise, opener: HTMLElement) => void;
  createTriggerRef?: RefObject<HTMLButtonElement | null>;
  createNotice?: string | null;
  onCreateExercise: (initialName: string, opener: HTMLElement) => void;
  /** The search text, which becomes the first name of an exercise that the search did not find. */
  search?: string;
  /** The closest alternatives while the user replaces an exercise, best first. */
  sameMuscleIds?: readonly string[];
}

const NO_IDS: readonly string[] = [];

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
  filterTriggerRef,
  onOpenFilters,
  onOrderChange,
  onSelectExercise,
  onEditExercise,
  onDeleteExercise,
  createTriggerRef,
  createNotice = null,
  onCreateExercise,
  search = "",
  sameMuscleIds = NO_IDS,
}: Props) {
  const locale = useLocale();
  const text = workoutsMessages[locale].catalogue;
  const laneNumbers = useMemo(() => new Map(draft.map(({ exerciseId }, index) => [exerciseId, index + 1])), [draft]);
  const recoveryAvailable = catalogue.length > 0 && catalogue.every(isRecoveryAware);
  const recoveryCatalogue = useMemo(() => filteredCatalogue.filter(isRecoveryAware), [filteredCatalogue]);
  const ordered = useMemo(() => orderRecoveryAwareCatalogue(recoveryCatalogue, order), [recoveryCatalogue, order]);
  const groups = useMemo<{ key: string; label: string | null; exercises: CatalogueExercise[] }[]>(() => {
    const same = new Set(sameMuscleIds);
    const byId = new Map(filteredCatalogue.map((exercise) => [exercise.id, exercise]));
    const first = {
      key: "same",
      label: boardMessages[locale].picker.same,
      exercises: sameMuscleIds.flatMap((id) => byId.get(id) ?? []),
    };
    const states: (RecoveryState | null)[] =
      !recoveryAvailable || order === "not-sorted"
        ? [null]
        : order === "ready-first"
          ? ["ready", "recovering"]
          : ["recovering", "ready"];
    const rest = states.map((state) => ({
      key: state ?? "all",
      label: state ? text.groups[state] : same.size > 0 ? boardMessages[locale].picker.other : null,
      exercises: (state ? ordered.filter((exercise) => exercise.recovery.state === state) : filteredCatalogue).filter(
        ({ id }) => !same.has(id),
      ),
    }));
    return [first, ...rest].filter(({ exercises }) => exercises.length > 0);
  }, [filteredCatalogue, locale, order, ordered, recoveryAvailable, sameMuscleIds, text.groups]);

  return (
    <section className="min-w-0">
      <h2 className="type-name sr-only text-2xl xl:not-sr-only xl:mt-6 2xl:mt-0">{text.heading}</h2>
      <div className="flex flex-wrap gap-1.5 sm:gap-2 xl:mt-4">
        <button
          ref={filterTriggerRef}
          type="button"
          onClick={onOpenFilters}
          className="press border-ink focus-visible:outline-ink inline-flex min-h-11 items-center gap-2 rounded-sm border-2 px-2 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-2.5 xl:hidden"
        >
          <SlidersHorizontal aria-hidden="true" className="hidden size-4 sm:block" /> {text.openFilters}
        </button>
        {recoveryAvailable && (
          <button
            type="button"
            aria-label={text.sortHint[order]}
            onClick={() => {
              onOrderChange(nextRecoveryOrder(order));
            }}
            className="press border-ink hover:bg-ink focus-visible:outline-ink inline-flex min-h-11 items-center rounded-sm border-2 px-2 text-sm font-bold hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-2.5"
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
          className="press border-ink hover:bg-ink focus-visible:outline-ink inline-flex min-h-11 items-center gap-2 rounded-sm border-2 px-2 text-sm font-bold hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45 sm:px-2.5"
        >
          <Plus aria-hidden="true" className="hidden size-4 sm:block" /> {text.createExercise}
        </button>
      </div>
      <p className="text-ink/75 mt-2.5 text-sm font-medium" role="status">
        {text.shown(filteredCatalogue.length, catalogue.length)}
      </p>
      {createNotice && (
        <p role="alert" className="border-ink mt-3 border-l-4 bg-white px-4 py-3 text-sm wrap-break-word">
          {createNotice}
        </p>
      )}
      <div className="mt-2 space-y-5" aria-label={text.listLabel}>
        {groups.map(({ key, label, exercises }) => (
          <div key={key}>
            {label && <h3 className="type-name pt-2 pb-2 text-xl">{label}</h3>}
            <ul className="border-ink border-y-2 bg-white">
              {exercises.map((exercise) => {
                const laneNumber = laneNumbers.get(exercise.id);
                const selected = laneNumber !== undefined;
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
                    laneNumber={laneNumber}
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
        <div className="border-ink mt-4 border-y-2 bg-white px-4 py-8 text-center">
          <Dumbbell aria-hidden="true" className="text-ink/50 mx-auto size-8" />
          <p className="text-ink mt-3 font-semibold">{text.noMatches}</p>
          <button
            type="button"
            disabled={pending}
            onClick={(event) => {
              onCreateExercise(search.trim(), event.currentTarget);
            }}
            className="press bg-ink mt-4 inline-flex min-h-11 items-center gap-2 rounded-sm px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus aria-hidden="true" className="size-4" /> {text.createExercise}
          </button>
        </div>
      )}
    </section>
  );
}
