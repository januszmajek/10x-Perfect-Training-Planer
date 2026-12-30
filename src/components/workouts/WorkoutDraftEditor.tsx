import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import CustomExerciseDialog from "@/components/workouts/CustomExerciseDialog";
import WorkoutCatalogueFilters from "@/components/workouts/WorkoutCatalogueFilters";
import WorkoutCataloguePanel from "@/components/workouts/WorkoutCataloguePanel";
import WorkoutDraftPanel, { type RerollSelectionControls } from "@/components/workouts/WorkoutDraftPanel";
import { getAiWorkoutDraftInteraction, type AiWorkoutDraftInteraction } from "@/lib/ai-workout-planner-state";
import {
  addDraftItem,
  filterCatalogue,
  MAX_WORKOUT_EXERCISES,
  moveDraftItem,
  removeDraftItem,
  replaceDraftItem,
  validateDraftItems,
  type CatalogueExercise,
  type ManualWorkoutDraftItem,
} from "@/lib/manual-workout-builder";
import type { AiWorkoutFeedbackControls } from "@/lib/ai-workout-feedback-client";
import {
  DEFAULT_WORKOUT_CATALOGUE_NAVIGATION,
  toWorkoutCatalogueNavigationUrl,
  type WorkoutCatalogueNavigationState,
} from "@/lib/workout-catalogue-navigation";

interface Props<T extends CatalogueExercise> {
  catalogue: T[];
  draft: ManualWorkoutDraftItem[];
  pending: boolean;
  saveLabel: string;
  error?: string | null;
  originalProposalExerciseIds?: readonly string[];
  feedback?: AiWorkoutFeedbackControls;
  preferenceError?: ReactNode;
  rerollSelection?: RerollSelectionControls;
  initialCatalogueNavigation: WorkoutCatalogueNavigationState;
  onChange: (draft: ManualWorkoutDraftItem[]) => void;
  onInteraction?: (interaction: AiWorkoutDraftInteraction) => void;
  onSave: () => void;
  onCancel: () => void;
  /** The parent adds the exercise to `catalogue` in the same update as the draft change. */
  onExerciseCreated: (exercise: CatalogueExercise) => void;
}

export default function WorkoutDraftEditor<T extends CatalogueExercise>({
  catalogue,
  draft,
  pending,
  saveLabel,
  error,
  originalProposalExerciseIds = [],
  feedback,
  preferenceError = null,
  rerollSelection,
  initialCatalogueNavigation,
  onChange,
  onInteraction,
  onSave,
  onCancel,
  onExerciseCreated,
}: Props<T>) {
  const [catalogueNavigation, setCatalogueNavigation] = useState(initialCatalogueNavigation);
  const [replacingIndex, setReplacingIndex] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterTriggerRef = useRef<HTMLButtonElement>(null);
  const [createRequest, setCreateRequest] = useState<{ initialName: string } | null>(null);
  const [listOnlyName, setListOnlyName] = useState<string | null>(null);
  const createTriggerRef = useRef<HTMLButtonElement>(null);
  const createOpenerRef = useRef<HTMLElement | null>(null);
  // Outlives the dialog, so a retry after the user closed and opened it again sends the same ID.
  const createAttemptIdsRef = useRef(new Map<string, string>());
  const unansweredCreatesRef = useRef(new Map<string, string>());
  const knownExerciseIds = useMemo(() => new Set(catalogue.map(({ id }) => id)), [catalogue]);
  const exercisesById = useMemo(() => new Map(catalogue.map((exercise) => [exercise.id, exercise])), [catalogue]);
  const filteredCatalogue = useMemo(
    () =>
      filterCatalogue(catalogue, {
        search: catalogueNavigation.search,
        muscleGroups: catalogueNavigation.muscles,
        equipment: catalogueNavigation.equipment,
      }),
    [catalogue, catalogueNavigation],
  );
  const muscleOptions = useMemo(() => {
    const options = new Map<string, string>();
    catalogue.forEach((exercise) => {
      exercise.muscles.forEach(({ code, name }) => options.set(code, name));
    });
    return [...options].sort(([, left], [, right]) => left.localeCompare(right));
  }, [catalogue]);
  const equipmentOptions = useMemo(() => [...new Set(catalogue.map(({ equipment }) => equipment))].sort(), [catalogue]);
  const draftValid = validateDraftItems(draft, knownExerciseIds);
  const filtersActive =
    catalogueNavigation.search !== "" ||
    catalogueNavigation.muscles.length > 0 ||
    catalogueNavigation.equipment.length > 0;
  const replacingExercise = replacingIndex === null ? null : draft[replacingIndex];
  const replacingExerciseName = replacingExercise ? exercisesById.get(replacingExercise.exerciseId)?.name : null;
  const originalProposalExerciseIdSet = useMemo(
    () => new Set(originalProposalExerciseIds),
    [originalProposalExerciseIds],
  );

  useEffect(() => {
    if (!filtersOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFiltersOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    const trigger = filterTriggerRef.current;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      trigger?.focus();
    };
  }, [filtersOpen]);

  useEffect(() => {
    const url = toWorkoutCatalogueNavigationUrl(
      window.location.pathname,
      new URLSearchParams(window.location.search),
      catalogueNavigation,
      catalogue,
    );
    if (`${window.location.pathname}${window.location.search}` !== url) {
      // The ClientRouter ignores Back and Forward to an entry without its state.
      window.history.replaceState(window.history.state, "", url);
    }
  }, [catalogue, catalogueNavigation]);

  function selectExercise(exerciseId: string) {
    if (replacingIndex !== null) {
      const replacedExerciseId = draft[replacingIndex]?.exerciseId;
      if (replacedExerciseId) {
        const interaction = getAiWorkoutDraftInteraction(originalProposalExerciseIdSet, {
          type: "swap",
          exerciseId: replacedExerciseId,
          replacementExerciseId: exerciseId,
        });
        if (interaction) onInteraction?.(interaction);
      }
      onChange(replaceDraftItem(draft, replacingIndex, exerciseId));
      setReplacingIndex(null);
      return;
    }
    onChange(addDraftItem(draft, exerciseId));
  }

  useEffect(() => {
    const opener = createOpenerRef.current;
    if (createRequest || !opener) return;
    createOpenerRef.current = null;
    // The button of the empty state goes away when the new exercise matches the search.
    (opener.isConnected ? opener : createTriggerRef.current)?.focus();
  }, [createRequest]);

  function openCreateDialog(initialName: string, opener: HTMLElement) {
    createOpenerRef.current = opener;
    setListOnlyName(null);
    setCreateRequest({ initialName });
  }

  function addCreatedExercise(exercise: CatalogueExercise) {
    // The next create with the same values is a new exercise, so the server must report the name as taken.
    // The other attempts keep their IDs, because the server can have saved one whose answer was lost.
    for (const [values, id] of createAttemptIdsRef.current) {
      if (id === exercise.id) createAttemptIdsRef.current.delete(values);
    }
    unansweredCreatesRef.current.delete(exercise.id);
    onExerciseCreated(exercise);
    if (replacingIndex === null && draft.length >= MAX_WORKOUT_EXERCISES) setListOnlyName(exercise.name);
    else selectExercise(exercise.id);
    setCreateRequest(null);
  }

  function getAttemptId(values: string): string {
    const exerciseId = createAttemptIdsRef.current.get(values) ?? crypto.randomUUID();
    createAttemptIdsRef.current.set(values, exerciseId);
    return exerciseId;
  }

  function removeItem(index: number, exerciseId: string) {
    const interaction = getAiWorkoutDraftInteraction(originalProposalExerciseIdSet, { type: "remove", exerciseId });
    if (interaction) onInteraction?.(interaction);
    onChange(removeDraftItem(draft, exerciseId));
    if (replacingIndex === index) setReplacingIndex(null);
    else if (replacingIndex !== null && replacingIndex > index) setReplacingIndex(replacingIndex - 1);
  }

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">
          {error}
        </div>
      )}
      {preferenceError && (
        <div role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">
          {preferenceError}
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[17rem_minmax(0,1fr)_minmax(20rem,0.85fr)] xl:items-start">
        <WorkoutCatalogueFilters
          open={filtersOpen}
          active={filtersActive}
          search={catalogueNavigation.search}
          selectedMuscles={catalogueNavigation.muscles}
          selectedEquipment={catalogueNavigation.equipment}
          muscles={muscleOptions}
          equipment={equipmentOptions}
          onClose={() => {
            setFiltersOpen(false);
          }}
          onReset={() => {
            setCatalogueNavigation(DEFAULT_WORKOUT_CATALOGUE_NAVIGATION);
          }}
          onSearchChange={(search) => {
            setCatalogueNavigation((current) => ({ ...current, search }));
          }}
          onToggleMuscle={(code) => {
            setCatalogueNavigation((current) => ({
              ...current,
              muscles: current.muscles.includes(code)
                ? current.muscles.filter((item) => item !== code)
                : [...current.muscles, code],
            }));
          }}
          onToggleEquipment={(equipment) => {
            setCatalogueNavigation((current) => ({
              ...current,
              equipment: current.equipment.includes(equipment)
                ? current.equipment.filter((item) => item !== equipment)
                : [...current.equipment, equipment],
            }));
          }}
        />
        <WorkoutCataloguePanel
          catalogue={catalogue}
          filteredCatalogue={filteredCatalogue}
          draft={draft}
          replacingIndex={replacingIndex}
          pending={pending}
          feedback={feedback}
          order={catalogueNavigation.recoveryOrder}
          filterTriggerRef={filterTriggerRef}
          onOpenFilters={() => {
            setFiltersOpen(true);
          }}
          onOrderChange={(recoveryOrder) => {
            setCatalogueNavigation((current) => ({ ...current, recoveryOrder }));
          }}
          onSelectExercise={selectExercise}
          createTriggerRef={createTriggerRef}
          onCreateExercise={openCreateDialog}
          search={catalogueNavigation.search}
          createNotice={
            listOnlyName !== null && draft.length >= MAX_WORKOUT_EXERCISES
              ? `Your workout already has ${MAX_WORKOUT_EXERCISES} exercises, so “${listOnlyName}” was only added to the exercise list.`
              : null
          }
        />
        <WorkoutDraftPanel
          draft={draft}
          exercisesById={exercisesById}
          replacingIndex={replacingIndex}
          replacingExerciseName={replacingExerciseName ?? null}
          pending={pending}
          draftValid={draftValid}
          saveLabel={saveLabel}
          rerollSelection={rerollSelection}
          onCancelReplace={() => {
            setReplacingIndex(null);
          }}
          onToggleReplace={(index) => {
            setReplacingIndex((current) => (current === index ? null : index));
          }}
          onUpdateItem={(index, update) => {
            onChange(draft.map((item, itemIndex) => (itemIndex === index ? { ...item, ...update } : item)));
          }}
          onMoveItem={(index, direction) => {
            onChange(moveDraftItem(draft, index, direction));
          }}
          onRemoveItem={removeItem}
          onSave={onSave}
          onCancel={onCancel}
        />
      </div>
      {createRequest && (
        <CustomExerciseDialog
          initialName={createRequest.initialName}
          muscles={muscleOptions}
          getAttemptId={getAttemptId}
          unansweredAttemptsRef={unansweredCreatesRef}
          onCreated={addCreatedExercise}
          onClose={() => {
            setCreateRequest(null);
          }}
        />
      )}
    </div>
  );
}
