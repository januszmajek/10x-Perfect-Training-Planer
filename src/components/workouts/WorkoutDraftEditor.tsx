import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocale } from "@/components/i18n";
import { Sheet } from "@/components/ui/sheet";
import { sessionMessages } from "@/lib/i18n/messages/session";
import CustomExerciseDeleteDialog from "@/components/workouts/CustomExerciseDeleteDialog";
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
import type { CustomExerciseUpdate } from "@/lib/custom-exercises";
import { getMuscleLabel } from "@/lib/i18n/labels";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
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
  onSaveAndStart?: () => void;
  /** Shown in place of the plan while it is empty. */
  start?: (openCatalogue: () => void) => ReactNode;
  /** Shown under the plan. */
  tools?: ReactNode;
  onCancel: () => void;
  /** The parent adds the exercise to `catalogue` in the same update as the draft change. */
  onExerciseCreated: (exercise: CatalogueExercise) => void;
  onExerciseUpdated: (update: CustomExerciseUpdate) => void;
  /** The parent marks the exercise as deleted in `catalogue`; it must not remove it. */
  onExerciseDeleted: (exerciseId: string) => void;
  /** Exercises of the saved plan that this editor updates. A deleted one of these can stay in the draft. */
  savedExerciseIds?: ReadonlySet<string>;
}

type ExerciseDialog =
  | { kind: "create"; initialName: string }
  | { kind: "edit" | "delete"; exercise: CatalogueExercise };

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
  onSaveAndStart,
  start,
  tools,
  onCancel,
  onExerciseCreated,
  onExerciseUpdated,
  onExerciseDeleted,
  savedExerciseIds,
}: Props<T>) {
  const locale = useLocale();
  const text = workoutsMessages[locale].builder;
  const draftText = workoutsMessages[locale].draft;
  const [catalogueNavigation, setCatalogueNavigation] = useState(initialCatalogueNavigation);
  const [replacingIndex, setReplacingIndex] = useState<number | null>(null);
  const [catalogueOpen, setCatalogueOpen] = useState(false);
  const [exerciseDialog, setExerciseDialog] = useState<ExerciseDialog | null>(null);
  const [listOnlyName, setListOnlyName] = useState<string | null>(null);
  const createTriggerRef = useRef<HTMLButtonElement>(null);
  const dialogOpenerRef = useRef<{ element: HTMLElement; exerciseId: string | null } | null>(null);
  // Outlives the dialog, so a retry after the user closed and opened it again sends the same ID.
  const createAttemptIdsRef = useRef(new Map<string, string>());
  const unansweredCreatesRef = useRef(new Map<string, string>());
  const knownExerciseIds = useMemo(() => new Set(catalogue.map(({ id }) => id)), [catalogue]);
  const exercisesById = useMemo(() => new Map(catalogue.map((exercise) => [exercise.id, exercise])), [catalogue]);
  // Saved data can name a deleted exercise, but the list, its counts, and its filters never offer one.
  const selectableCatalogue = useMemo(() => catalogue.filter(({ isDeleted }) => !isDeleted), [catalogue]);
  const muscleOptions = useMemo(() => {
    const options = new Map<string, string>();
    selectableCatalogue.forEach((exercise) => {
      exercise.muscles.forEach(({ code, name }) => options.set(code, getMuscleLabel(locale, code, name)));
    });
    return [...options].sort(([, left], [, right]) => left.localeCompare(right, locale));
  }, [selectableCatalogue, locale]);
  const equipmentOptions = useMemo(
    () => [...new Set(selectableCatalogue.map(({ equipment }) => equipment))].sort(),
    [selectableCatalogue],
  );
  // An edit or a delete can remove the last exercise of a selected option, which the user could then not clear.
  const activeMuscles = useMemo(
    () => catalogueNavigation.muscles.filter((code) => muscleOptions.some(([option]) => option === code)),
    [catalogueNavigation.muscles, muscleOptions],
  );
  const activeEquipment = useMemo(
    () => catalogueNavigation.equipment.filter((equipment) => equipmentOptions.includes(equipment)),
    [catalogueNavigation.equipment, equipmentOptions],
  );
  const filteredCatalogue = useMemo(
    () =>
      filterCatalogue(selectableCatalogue, {
        search: catalogueNavigation.search,
        muscleGroups: activeMuscles,
        equipment: activeEquipment,
      }),
    [selectableCatalogue, catalogueNavigation.search, activeMuscles, activeEquipment],
  );
  const draftValid = validateDraftItems(draft, knownExerciseIds);
  const filtersActive = catalogueNavigation.search !== "" || activeMuscles.length > 0 || activeEquipment.length > 0;
  const replacingExercise = replacingIndex === null ? null : draft[replacingIndex];
  const replacingExerciseName = replacingExercise ? exercisesById.get(replacingExercise.exerciseId)?.name : null;
  const originalProposalExerciseIdSet = useMemo(
    () => new Set(originalProposalExerciseIds),
    [originalProposalExerciseIds],
  );

  useEffect(() => {
    const url = toWorkoutCatalogueNavigationUrl(
      window.location.pathname,
      new URLSearchParams(window.location.search),
      catalogueNavigation,
      selectableCatalogue,
    );
    if (`${window.location.pathname}${window.location.search}` !== url) {
      // The ClientRouter ignores Back and Forward to an entry without its state.
      window.history.replaceState(window.history.state, "", url);
    }
  }, [selectableCatalogue, catalogueNavigation]);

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
      setCatalogueOpen(false);
      return;
    }
    onChange(addDraftItem(draft, exerciseId));
  }

  useEffect(() => {
    const opener = dialogOpenerRef.current;
    if (exerciseDialog || !opener) return;
    dialogOpenerRef.current = null;
    // An edit can move the card to another group, and a new or deleted exercise can remove the button.
    const target = opener.element.isConnected
      ? opener.element
      : document.querySelector<HTMLElement>(`[data-edit-exercise="${opener.exerciseId}"]`);
    (target ?? createTriggerRef.current)?.focus();
  }, [exerciseDialog]);

  function openExerciseDialog(next: ExerciseDialog, element: HTMLElement) {
    dialogOpenerRef.current = { element, exerciseId: next.kind === "create" ? null : next.exercise.id };
    setListOnlyName(null);
    setExerciseDialog(next);
  }

  function openCreateDialog(initialName: string, opener: HTMLElement) {
    openExerciseDialog({ kind: "create", initialName }, opener);
  }

  function closeExerciseDialog() {
    setExerciseDialog(null);
  }

  /**
   * Drops the create attempts that no longer apply after a save. Their IDs or names belong to an exercise that exists
   * in another form now, so a later create must not reuse them.
   */
  function forgetCreateAttempts(exerciseId: string, ...names: string[]) {
    const keys = new Set(names.map((name) => name.toLowerCase()));
    for (const [values, id] of createAttemptIdsRef.current) {
      const { name } = JSON.parse(values) as { name: string };
      if (id === exerciseId || keys.has(name.toLowerCase())) createAttemptIdsRef.current.delete(values);
    }
    for (const [id, name] of unansweredCreatesRef.current) {
      if (id === exerciseId || keys.has(name)) unansweredCreatesRef.current.delete(id);
    }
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
    closeExerciseDialog();
  }

  function applyExerciseUpdate(previous: CatalogueExercise, update: CustomExerciseUpdate) {
    forgetCreateAttempts(previous.id, previous.name, update.exercise.name);
    onExerciseUpdated(update);
    closeExerciseDialog();
  }

  /** What a delete does to the unsaved draft. */
  function getDeletionEffect(exerciseId: string): "kept" | "removed" | "none" {
    if (!draft.some((item) => item.exerciseId === exerciseId)) return "none";
    return savedExerciseIds?.has(exerciseId) ? "kept" : "removed";
  }

  function applyExerciseDeletion(exercise: CatalogueExercise) {
    forgetCreateAttempts(exercise.id, exercise.name);
    onExerciseDeleted(exercise.id);
    const index = draft.findIndex((item) => item.exerciseId === exercise.id);
    if (getDeletionEffect(exercise.id) === "removed") removeItem(index, exercise.id);
    closeExerciseDialog();
  }

  function getAttemptId(values: string): string {
    const exerciseId = createAttemptIdsRef.current.get(values) ?? crypto.randomUUID();
    createAttemptIdsRef.current.set(values, exerciseId);
    return exerciseId;
  }

  function openCatalogue(index: number | null = null) {
    setReplacingIndex(index);
    setCatalogueOpen(true);
  }

  function removeItem(index: number, exerciseId: string) {
    const interaction = getAiWorkoutDraftInteraction(originalProposalExerciseIdSet, { type: "remove", exerciseId });
    if (interaction) onInteraction?.(interaction);
    onChange(removeDraftItem(draft, exerciseId));
    if (replacingIndex === index) setReplacingIndex(null);
    else if (replacingIndex !== null && replacingIndex > index) setReplacingIndex(replacingIndex - 1);
  }

  return (
    <div>
      {preferenceError && !catalogueOpen && (
        <div role="alert" className="text-destructive mb-3 text-sm leading-snug">
          {preferenceError}
        </div>
      )}
      <WorkoutDraftPanel
        draft={draft}
        exercisesById={exercisesById}
        pending={pending}
        draftValid={draftValid}
        saveLabel={saveLabel}
        error={error ?? null}
        rerollSelection={rerollSelection}
        start={start?.(() => {
          openCatalogue();
        })}
        tools={tools}
        onOpenCatalogue={() => {
          openCatalogue();
        }}
        onReplace={openCatalogue}
        onUpdateItem={(index, update) => {
          onChange(draft.map((item, itemIndex) => (itemIndex === index ? { ...item, ...update } : item)));
        }}
        onMoveItem={(index, direction) => {
          onChange(moveDraftItem(draft, index, direction));
        }}
        onRemoveItem={removeItem}
        onSave={onSave}
        onSaveAndStart={onSaveAndStart}
        onCancel={onCancel}
      />
      <Sheet
        open={catalogueOpen}
        onClose={() => {
          setCatalogueOpen(false);
        }}
        title={
          replacingExerciseName
            ? sessionMessages[locale].picker.replaceTitle(replacingExerciseName)
            : draftText.addExercise
        }
        footer={
          <>
            {preferenceError && (
              <div role="alert" className="text-destructive mb-3 text-sm leading-snug">
                {preferenceError}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setCatalogueOpen(false);
              }}
              className="press bg-primary text-primary-foreground flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl px-5 font-semibold"
            >
              <span>{draftText.showPlan}</span>
              <span role="status" className="text-sm font-medium">
                {draftText.inPlan(draft.length)}
              </span>
            </button>
          </>
        }
      >
        <div className="min-h-[65dvh]">
          <WorkoutCatalogueFilters
            active={filtersActive}
            search={catalogueNavigation.search}
            selectedMuscles={activeMuscles}
            selectedEquipment={activeEquipment}
            muscles={muscleOptions}
            equipment={equipmentOptions}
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
            catalogue={selectableCatalogue}
            filteredCatalogue={filteredCatalogue}
            draft={draft}
            replacingIndex={replacingIndex}
            pending={pending}
            feedback={feedback}
            order={catalogueNavigation.recoveryOrder}
            onOrderChange={(recoveryOrder) => {
              setCatalogueNavigation((current) => ({ ...current, recoveryOrder }));
            }}
            onSelectExercise={selectExercise}
            onEditExercise={(exercise, opener) => {
              openExerciseDialog({ kind: "edit", exercise }, opener);
            }}
            onDeleteExercise={(exercise, opener) => {
              openExerciseDialog({ kind: "delete", exercise }, opener);
            }}
            createTriggerRef={createTriggerRef}
            onCreateExercise={openCreateDialog}
            search={catalogueNavigation.search}
            createNotice={
              listOnlyName !== null && draft.length >= MAX_WORKOUT_EXERCISES
                ? text.listOnlyNotice(MAX_WORKOUT_EXERCISES, listOnlyName)
                : null
            }
          />
        </div>
      </Sheet>
      {exerciseDialog?.kind === "create" && (
        <CustomExerciseDialog
          initialName={exerciseDialog.initialName}
          muscles={muscleOptions}
          getAttemptId={getAttemptId}
          unansweredAttemptsRef={unansweredCreatesRef}
          onCreated={addCreatedExercise}
          onClose={closeExerciseDialog}
        />
      )}
      {exerciseDialog?.kind === "edit" && (
        <CustomExerciseDialog
          exercise={exerciseDialog.exercise}
          muscles={muscleOptions}
          onUpdated={(update) => {
            applyExerciseUpdate(exerciseDialog.exercise, update);
          }}
          onClose={closeExerciseDialog}
        />
      )}
      {exerciseDialog?.kind === "delete" && (
        <CustomExerciseDeleteDialog
          exercise={exerciseDialog.exercise}
          draftEffect={getDeletionEffect(exerciseDialog.exercise.id)}
          onDeleted={() => {
            applyExerciseDeletion(exerciseDialog.exercise);
          }}
          onClose={closeExerciseDialog}
        />
      )}
    </div>
  );
}
