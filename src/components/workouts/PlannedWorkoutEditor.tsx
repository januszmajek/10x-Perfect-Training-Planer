import { useEffect, useMemo, useRef, useState } from "react";
import { LocaleProvider } from "@/components/i18n";
import { useWorkoutCatalogue } from "@/components/hooks/useWorkoutCatalogue";
import WorkoutDraftEditor from "@/components/workouts/WorkoutDraftEditor";
import {
  areDraftsEqual,
  createDraftFromCurrentPlan,
  validateDraftItems,
  type CatalogueExercise,
  type ManualWorkoutDraftItem,
} from "@/lib/manual-workout-builder";
import type { Locale } from "@/lib/i18n/locale";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import { openDashboard } from "@/lib/open-dashboard";
import { PLANNED_WORKOUT_API_PATH, parseCurrentPlanResponse } from "@/lib/planned-workout-client";
import { resolvePlannedWorkoutConflict } from "@/lib/planned-workout-conflict";
import { PLANNED_WORKOUT_MUTATION_VERSION } from "@/lib/planned-workout-mutation";
import type { CurrentPlannedWorkout, WorkoutErrorCode } from "@/lib/planned-workouts";
import type { WorkoutCatalogueNavigationState } from "@/lib/workout-catalogue-navigation";
import { setClientToastStatus } from "@/lib/toast-notifications";

interface Props {
  catalogue: CatalogueExercise[];
  initialPlan: CurrentPlannedWorkout;
  initialCatalogueNavigation: WorkoutCatalogueNavigationState;
  locale: Locale;
}

interface ApiFailureEnvelope {
  code: WorkoutErrorCode;
  requestId: string;
}

type EditorTexts = (typeof workoutsMessages)["en"]["editor"];
type ErrorKey = WorkoutErrorCode | keyof EditorTexts["localErrors"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSaveSuccess(value: unknown, expectedWorkoutId: string): value is { workoutId: string; revision: number } {
  return (
    isRecord(value) &&
    value.workoutId === expectedWorkoutId &&
    Number.isSafeInteger(value.revision) &&
    (value.revision as number) > 0
  );
}

async function readApiFailure(response: Response): Promise<ApiFailureEnvelope | null> {
  try {
    const value: unknown = await response.json();
    if (!isRecord(value) || typeof value.code !== "string" || typeof value.requestId !== "string") return null;
    if (!Object.hasOwn(workoutsMessages.en.editor.apiErrors, value.code)) return null;
    return { code: value.code as WorkoutErrorCode, requestId: value.requestId };
  } catch {
    return null;
  }
}

export default function PlannedWorkoutEditor({
  catalogue: initialCatalogue,
  initialPlan,
  initialCatalogueNavigation,
  locale,
}: Props) {
  const messages = workoutsMessages[locale];
  const text = messages.editor;
  const errorTexts = { ...text.apiErrors, ...text.localErrors };
  const { catalogue, addExercise, updateExercise, markExerciseDeleted } = useWorkoutCatalogue(initialCatalogue, locale);
  const initialDraft = useMemo(() => createDraftFromCurrentPlan(initialPlan.exercises), [initialPlan.exercises]);
  const [draft, setDraft] = useState<ManualWorkoutDraftItem[]>(initialDraft);
  const [baseline, setBaseline] = useState<ManualWorkoutDraftItem[]>(initialDraft);
  const [displayedPlan, setDisplayedPlan] = useState(initialPlan);
  const [conflictPlan, setConflictPlan] = useState<CurrentPlannedWorkout | null>(null);
  const [conflictDialogOpen, setConflictDialogOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const conflictDialogRef = useRef<HTMLDialogElement>(null);
  const discardDialogRef = useRef<HTMLDialogElement>(null);
  const leavingRef = useRef(false);
  const knownExerciseIds = useMemo(() => new Set(catalogue.map(({ id }) => id)), [catalogue]);
  const exerciseNamesById = useMemo(() => new Map(catalogue.map(({ id, name }) => [id, name])), [catalogue]);
  // The plan that the next save updates. The server accepts a deleted exercise only if this plan contains it.
  const savedExerciseIds = useMemo(
    () => new Set((conflictPlan ?? displayedPlan).exercises.map(({ exerciseId }) => exerciseId)),
    [conflictPlan, displayedPlan],
  );
  const dirty = !areDraftsEqual(draft, baseline);
  const draftValid = validateDraftItems(draft, knownExerciseIds);

  useEffect(() => {
    if (!dirty) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (leavingRef.current) return;
      event.preventDefault();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [dirty]);

  useEffect(() => {
    const dialog = discardDialogRef.current;
    if (!dialog) return;
    if (confirmingDiscard && !dialog.open) dialog.showModal();
    if (!confirmingDiscard && dialog.open) dialog.close();
  }, [confirmingDiscard]);

  useEffect(() => {
    const dialog = conflictDialogRef.current;
    if (!dialog) return;
    if (conflictDialogOpen && !dialog.open) dialog.showModal();
    if (!conflictDialogOpen && dialog.open) dialog.close();
  }, [conflictDialogOpen]);

  async function loadLatestPlan(): Promise<CurrentPlannedWorkout | null> {
    const response = await fetch(PLANNED_WORKOUT_API_PATH, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    });
    if (!response.ok) throw new Error("REFRESH_FAILED");
    const value: unknown = await response.json();
    const currentPlan = parseCurrentPlanResponse(value);
    if (currentPlan === undefined) throw new Error("REFRESH_INVALID");
    return currentPlan;
  }

  function returnToDashboard(status?: "workout-changed" | "workout-updated") {
    leavingRef.current = true;
    if (status) setClientToastStatus(status);
    void openDashboard();
  }

  async function handleStaleSave() {
    try {
      const latestPlan = await loadLatestPlan();
      const transition = resolvePlannedWorkoutConflict("stale_plan", latestPlan);
      if (transition.kind === "latest-plan-missing") {
        returnToDashboard("workout-changed");
        return;
      }
      setDisplayedPlan(transition.latestPlan);
      setConflictPlan(transition.latestPlan);
      setConflictDialogOpen(true);
      setError(null);
    } catch {
      setConflictDialogOpen(false);
      setError("latestLoadFailed");
    }
  }

  async function submitSave(plan: CurrentPlannedWorkout) {
    if (!validateDraftItems(draft, knownExerciseIds)) {
      setError("invalidPrescriptions");
      return;
    }

    setPending(true);
    setError(null);
    setRequestId(null);
    try {
      const response = await fetch(PLANNED_WORKOUT_API_PATH, {
        method: "PUT",
        credentials: "same-origin",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          version: PLANNED_WORKOUT_MUTATION_VERSION,
          expectedWorkoutId: plan.id,
          expectedRevision: plan.revision,
          exercises: draft,
        }),
      });

      if (response.ok) {
        const value: unknown = await response.json();
        if (!isSaveSuccess(value, plan.id)) throw new Error("INVALID_SUCCESS_RESPONSE");
        returnToDashboard("workout-updated");
        return;
      }

      const failure = await readApiFailure(response);
      if (!failure) throw new Error("UNEXPECTED_RESPONSE");
      setError(failure.code);
      setRequestId(failure.requestId);
      if (failure.code === "stale_plan") await handleStaleSave();
      // The error shows behind the conflict dialog.
      else setConflictDialogOpen(false);
    } catch {
      setConflictDialogOpen(false);
      setError("network");
    } finally {
      // Stay locked until the dashboard replaces this page, so a second tap cannot save again.
      if (!leavingRef.current) setPending(false);
    }
  }

  function handleSave() {
    if (!dirty || !draftValid || pending) return;
    void submitSave(conflictPlan ?? displayedPlan);
  }

  function handleLoadLatest() {
    if (!conflictPlan || pending) return;
    const nextDraft = createDraftFromCurrentPlan(conflictPlan.exercises);
    setDisplayedPlan(conflictPlan);
    setBaseline(nextDraft);
    setDraft(nextDraft);
    setConflictPlan(null);
    setConflictDialogOpen(false);
    setError(null);
    setRequestId(null);
  }

  return (
    <LocaleProvider locale={locale}>
      <WorkoutDraftEditor
        catalogue={catalogue}
        draft={draft}
        pending={pending}
        saveLabel={conflictPlan ? text.reviewConflict : text.saveChanges}
        error={error && errorTexts[error]}
        initialCatalogueNavigation={initialCatalogueNavigation}
        onChange={(nextDraft) => {
          setDraft(nextDraft);
          setError(null);
          setRequestId(null);
        }}
        onExerciseCreated={addExercise}
        onExerciseUpdated={updateExercise}
        onExerciseDeleted={markExerciseDeleted}
        savedExerciseIds={savedExerciseIds}
        onSave={() => {
          if (conflictPlan) setConflictDialogOpen(true);
          else handleSave();
        }}
        onCancel={() => {
          if (pending) return;
          if (dirty) setConfirmingDiscard(true);
          else returnToDashboard();
        }}
      />

      {requestId && (
        <p className="text-destructive mt-3 text-xs">
          {messages.supportRequestId} <span className="font-mono">{requestId}</span>
        </p>
      )}

      {conflictPlan && (
        <dialog
          ref={conflictDialogRef}
          aria-labelledby="workout-conflict-title"
          aria-describedby="workout-conflict-description"
          onCancel={(event) => {
            if (pending) event.preventDefault();
            else setConflictDialogOpen(false);
          }}
          onClose={() => {
            setConflictDialogOpen(false);
          }}
          className="border-caution/35 bg-popover text-foreground backdrop:bg-scrim m-auto w-[calc(100%-2rem)] max-w-3xl rounded-2xl border p-5 sm:p-6"
        >
          <p className="text-caution text-sm font-medium tracking-wide uppercase">{text.conflict.eyebrow}</p>
          <h2 id="workout-conflict-title" className="text-foreground mt-2 text-xl font-bold">
            {text.conflict.title}
          </h2>
          <p id="workout-conflict-description" className="text-muted-foreground mt-2 text-sm leading-6">
            {text.conflict.description}
          </p>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="border-border bg-background/60 rounded-xl border p-4">
              <h3 className="text-foreground text-sm font-semibold">{text.conflict.localDraft}</h3>
              <ol className="text-muted-foreground mt-2 space-y-2 text-sm leading-6">
                {draft.map((item, index) => (
                  <li key={item.exerciseId} className="flex gap-2 wrap-break-word">
                    <span className="text-muted-foreground shrink-0">{index + 1}.</span>
                    <span>
                      {exerciseNamesById.get(item.exerciseId) ?? messages.draft.unknownExercise} ({item.sets} ×{" "}
                      {item.reps})
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="border-border bg-background/60 rounded-xl border p-4">
              <h3 className="text-foreground text-sm font-semibold">{text.conflict.latestPlan}</h3>
              <ol className="text-muted-foreground mt-2 space-y-2 text-sm leading-6">
                {conflictPlan.exercises.map((exercise, index) => (
                  <li key={exercise.exerciseId} className="flex gap-2 wrap-break-word">
                    <span className="text-muted-foreground shrink-0">{index + 1}.</span>
                    <span>
                      {exercise.name} ({exercise.sets} × {exercise.reps})
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row-reverse">
            <button
              type="button"
              disabled={pending || !draftValid}
              onClick={handleSave}
              className="bg-caution text-background inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45"
            >
              {pending ? messages.saving : text.conflict.overwrite}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={handleLoadLatest}
              className="border-border text-foreground inline-flex min-h-11 items-center justify-center rounded-lg border px-4 py-2.5 text-sm font-semibold disabled:opacity-45"
            >
              {text.conflict.loadLatest}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setConflictDialogOpen(false);
              }}
              className="border-border text-foreground inline-flex min-h-11 items-center justify-center rounded-lg border px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45"
            >
              {messages.keepEditing}
            </button>
          </div>
          {requestId && (
            <p className="text-caution mt-4 text-xs">
              {messages.supportRequestId} {requestId}
            </p>
          )}
        </dialog>
      )}

      <dialog
        ref={discardDialogRef}
        aria-labelledby="discard-title"
        aria-describedby="discard-description"
        onCancel={(event) => {
          if (pending) event.preventDefault();
          else setConfirmingDiscard(false);
        }}
        onClose={() => {
          setConfirmingDiscard(false);
        }}
        className="border-border bg-popover text-foreground backdrop:bg-scrim m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border p-5"
      >
        <p className="text-caution text-sm font-medium tracking-wide uppercase">{text.discard.eyebrow}</p>
        <h2 id="discard-title" className="mt-2 text-2xl font-bold">
          {text.discard.title}
        </h2>
        <p id="discard-description" className="text-muted-foreground mt-3 text-sm leading-6">
          {text.discard.description}
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              returnToDashboard();
            }}
            className="bg-destructive text-destructive-foreground min-h-11 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-45"
          >
            {text.discard.confirm}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setConfirmingDiscard(false);
            }}
            className="border-border text-foreground min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-45"
          >
            {messages.keepEditing}
          </button>
        </div>
      </dialog>
    </LocaleProvider>
  );
}
