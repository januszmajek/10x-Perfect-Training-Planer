import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import type { TransitionBeforePreparationEvent } from "astro:transitions/client";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { LocaleProvider } from "@/components/i18n";
import { useWorkoutSession } from "@/components/hooks/useWorkoutSession";
import FinishSheet from "@/components/workouts/FinishSheet";
import WorkoutBoard from "@/components/workouts/WorkoutBoard";
import { formatDate } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/locale";
import { boardMessages } from "@/lib/i18n/messages/board";
import { planMessages } from "@/lib/i18n/messages/plan";
import {
  areDraftsEqual,
  createDraftFromCurrentPlan,
  type CatalogueExercise,
  type ManualWorkoutDraftItem,
} from "@/lib/manual-workout-builder";
import {
  forgetPendingCompletion,
  readPendingCompletion,
  watchPendingCompletion,
  writePendingCompletion,
} from "@/lib/pending-completion";
import {
  COMPLETION_GRACE_PERIOD_MS,
  IDLE_COMPLETION_STATE,
  reduceCompletionState,
  type CompletionEvent,
  type CompletionState,
} from "@/lib/planned-workout-completion";
import { openDashboard } from "@/lib/open-dashboard";
import {
  classifyCompletionReconciliation,
  parseCompletionReconciliationResponse,
  PLANNED_WORKOUT_API_PATH,
} from "@/lib/planned-workout-client";
import { PLANNED_WORKOUT_MUTATION_VERSION } from "@/lib/planned-workout-mutation";
import type { CurrentPlannedWorkout, WorkoutErrorCode } from "@/lib/planned-workouts";
import { setClientToastStatus } from "@/lib/toast-notifications";
import { saveRecordedPlan, type FinishSaveError } from "@/lib/workout-finish";
import { forgetSession, selectRecordedItems, type Lane } from "@/lib/workout-session";

interface Props {
  plan: CurrentPlannedWorkout;
  /** For the names, the swaps, and the new lanes of a workout in progress. */
  catalogue: CatalogueExercise[];
  locale: Locale;
}

interface ApiFailureEnvelope {
  code: WorkoutErrorCode;
  requestId: string;
}

type PlanTexts = (typeof planMessages)["en"];
/** A key, so that the text follows the language. */
type PlanError =
  | { action: "completion"; key: keyof PlanTexts["completion"]["errors"] }
  | { action: "delete"; key: keyof PlanTexts["deleteDialog"]["errors"] }
  | { action: "save"; key: FinishSaveError };

const COMPLETION_TOAST_ID = "workout-completion";
// Sonner removes a closed toast by its ID after the exit animation, so the next toast needs a different ID.
const COMMITTING_TOAST_ID = "workout-completion-committing";

/** The longest time that a link waits for the answer, so that the next page can show the new state. */
const LEAVE_WAIT_LIMIT_MS = 3_000;

function dismissCompletionToasts() {
  toast.dismiss(COMPLETION_TOAST_ID);
  toast.dismiss(COMMITTING_TOAST_ID);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readApiFailure(response: Response): Promise<ApiFailureEnvelope | null> {
  try {
    const value: unknown = await response.json();
    if (!isRecord(value) || typeof value.code !== "string" || typeof value.requestId !== "string") return null;
    if (!Object.hasOwn(planMessages.en.completion.errors, value.code)) return null;
    return { code: value.code as WorkoutErrorCode, requestId: value.requestId };
  } catch {
    return null;
  }
}

function formatCreatedAt(value: string, locale: Locale): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return planMessages[locale].creationTimeUnavailable;
  return formatDate(locale, date, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
}

/** Ink, so that a message does not look like a lane. */
function BoardNotice({ alert = false, children }: { alert?: boolean; children: ReactNode }) {
  return (
    <div
      role={alert ? "alert" : "status"}
      className="bg-ink my-2 px-4 py-3 text-sm leading-snug font-medium text-white sm:px-6"
    >
      {children}
    </div>
  );
}

export default function PlannedWorkoutSummary({ plan, catalogue, locale }: Props) {
  const text = planMessages[locale];
  const boardText = boardMessages[locale];
  const knownExerciseIds = useMemo(() => new Set(catalogue.map(({ id }) => id)), [catalogue]);
  const names = useMemo(
    () =>
      new Map([
        ...catalogue.map(({ id, name }) => [id, name] as const),
        ...plan.exercises.map(({ exerciseId, name }) => [exerciseId, name] as const),
      ]),
    [catalogue, plan.exercises],
  );
  const planItems = useMemo(() => createDraftFromCurrentPlan(plan.exercises), [plan.exercises]);
  const workout = useWorkoutSession(plan, knownExerciseIds);
  const lanes = workout.session?.lanes ?? null;
  const [includedIds, setIncludedIds] = useState<ReadonlySet<string>>(new Set());
  const [finishing, setFinishing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recordedCount, setRecordedCount] = useState(plan.exercises.length);
  /** What the server has. A finish without some exercises saves a shorter plan before the completion. */
  const savedPlanRef = useRef({ revision: plan.revision, items: planItems });
  const savingRef = useRef(false);
  const mountedRef = useRef(true);
  const [completionState, setCompletionState] = useState<CompletionState>(IDLE_COMPLETION_STATE);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<PlanError | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const completionStateRef = useRef<CompletionState>(IDLE_COMPLETION_STATE);
  const timerRef = useRef<number | null>(null);
  const submissionRef = useRef<Promise<void> | null>(null);
  /** The user opened another page. That page reports the result, and nothing may bring the user back. */
  const leavingRef = useRef(false);
  const leftWithoutAnswerRef = useRef(false);
  const markDoneRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mutationsLocked = completionState.kind !== "idle" || deleting || saving;
  const errorText =
    error &&
    (error.action === "completion"
      ? text.completion.errors[error.key]
      : error.action === "save"
        ? boardText.saveErrors[error.key]
        : text.deleteDialog.errors[error.key]);

  function clearCompletionTimer() {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }

  function restoreCard() {
    clearCompletionTimer();
    dismissCompletionToasts();
    window.requestAnimationFrame(() => markDoneRef.current?.focus());
  }

  function resetCompletion(errorKey?: keyof PlanTexts["completion"]["errors"], nextRequestId?: string | null) {
    clearCompletionTimer();
    dismissCompletionToasts();
    forgetPendingCompletion();
    completionStateRef.current = IDLE_COMPLETION_STATE;
    setCompletionState(IDLE_COMPLETION_STATE);
    if (errorKey) {
      setError({ action: "completion", key: errorKey });
      setRequestId(nextRequestId ?? null);
      window.requestAnimationFrame(() => markDoneRef.current?.focus());
    }
  }

  function scheduleDeadline(deadline: number, now: number) {
    clearCompletionTimer();
    timerRef.current = window.setTimeout(
      () => {
        dispatchCompletion({ type: "deadline-reached", deadline, now: Date.now() });
      },
      Math.max(0, deadline - now),
    );
  }

  function dispatchCompletion(event: CompletionEvent) {
    const transition = reduceCompletionState(completionStateRef.current, event);
    completionStateRef.current = transition.state;
    setCompletionState(transition.state);

    if (transition.effect.type === "schedule" && "now" in event) {
      scheduleDeadline(transition.effect.deadline, event.now);
      if (event.type === "start") {
        toast(
          <span>
            {text.completion.scheduled}
            <span aria-hidden="true" className="completion-action-toast-progress" />
          </span>,
          {
            id: COMPLETION_TOAST_ID,
            className: "completion-action-toast",
            closeButton: true,
            duration: COMPLETION_GRACE_PERIOD_MS,
            // The buttons are in the "cancel" and "action" places of Sonner. Neither one calls onDismiss.
            cancel: {
              label: text.completion.finishNow,
              onClick: () => {
                dispatchCompletion({ type: "undo-declined" });
              },
            },
            action: {
              label: text.completion.undo,
              onClick: (clickEvent) => {
                clickEvent.preventDefault();
                dispatchCompletion({ type: "undo", now: Date.now() });
              },
            },
          },
        );
      }
    }
    if (transition.effect.type === "restore") restoreCard();
    if (transition.effect.type === "submit") {
      clearCompletionTimer();
      if (event.type === "undo-declined") toast.dismiss(COMPLETION_TOAST_ID);
      toast(text.completion.marking, {
        id: event.type === "undo-declined" ? COMMITTING_TOAST_ID : COMPLETION_TOAST_ID,
        closeButton: true,
        duration: Infinity,
        icon: <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />,
      });
      submissionRef.current = submitCompletion();
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirmingDelete && !dialog.open) dialog.showModal();
    if (!confirmingDelete && dialog.open) dialog.close();
  }, [confirmingDelete]);

  // Only a press of the close button is a clear wish to finish now. Sonner's onDismiss also reports swipes.
  const finishOnClose = useEffectEvent(({ target }: MouseEvent) => {
    if (target instanceof Element && target.closest(".completion-action-toast [data-close-button]")) {
      dispatchCompletion({ type: "undo-declined" });
    }
  });

  useEffect(() => {
    if (completionState.kind !== "grace-period") return;

    let animationFrame = 0;
    const focusUndoAction = () => {
      const undoAction = document.querySelector<HTMLElement>(".completion-action-toast [data-action]");
      if (undoAction) {
        undoAction.focus();
        return;
      }
      animationFrame = window.requestAnimationFrame(focusUndoAction);
    };
    animationFrame = window.requestAnimationFrame(focusUndoAction);

    const handleClick = (event: MouseEvent) => {
      finishOnClose(event);
    };
    document.addEventListener("click", handleClick, true);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      document.removeEventListener("click", handleClick, true);
    };
  }, [completionState.kind]);

  const finishOnLeave = useEffectEvent((event: Event) => {
    if (event.type === "visibilitychange") {
      // On a phone, this can be the last event before the system stops the page.
      if (document.visibilityState === "hidden") dispatchCompletion({ type: "undo-declined" });
      return;
    }

    leavingRef.current = true;
    dispatchCompletion({ type: "undo-declined" });
    if (event.type === "pagehide") return;

    // A link, the Back button or the sign-out form. The router keeps this page until its loader has the next one.
    const navigation = event as TransitionBeforePreparationEvent;
    const loadPage = navigation.loader;
    navigation.loader = async () => {
      let timer = 0;
      const timeLimit = new Promise<void>((resolve) => {
        timer = window.setTimeout(() => {
          leftWithoutAnswerRef.current = true;
          resolve();
        }, LEAVE_WAIT_LIMIT_MS);
      });
      await Promise.race([submissionRef.current, timeLimit]);
      window.clearTimeout(timer);
      await loadPage();
    };
  });

  const completionActive = completionState.kind !== "idle";
  useEffect(() => {
    if (!completionActive) return;

    const handleLeave = (event: Event) => {
      finishOnLeave(event);
    };
    document.addEventListener("visibilitychange", handleLeave);
    document.addEventListener("astro:before-preparation", handleLeave);
    window.addEventListener("pagehide", handleLeave);
    return () => {
      document.removeEventListener("visibilitychange", handleLeave);
      document.removeEventListener("astro:before-preparation", handleLeave);
      window.removeEventListener("pagehide", handleLeave);
    };
  }, [completionActive]);

  // This page can load before a completion that was sent on the way here has ended. Do not offer the old plan then.
  useEffect(() => {
    const pending = readPendingCompletion();
    if (pending?.workoutId !== plan.id || pending.revision !== plan.revision) return;

    let active = true;
    completionStateRef.current = { kind: "committing" };
    setCompletionState(completionStateRef.current);
    void watchPendingCompletion()?.then(({ kind }) => {
      if (!active || kind === "completed" || kind === "changed") return;
      completionStateRef.current = IDLE_COMPLETION_STATE;
      setCompletionState(IDLE_COMPLETION_STATE);
    });
    return () => {
      active = false;
    };
  }, [plan.id, plan.revision]);

  useEffect(() => {
    mountedRef.current = true;
    // The script in dashboard.astro hides the board until the workout in progress is ready.
    document.documentElement.removeAttribute("data-resume-workout");
    return () => {
      mountedRef.current = false;
      clearCompletionTimer();
      dismissCompletionToasts();
    };
  }, []);

  function isLeaving() {
    return leavingRef.current;
  }

  /** Keeps the answer for the page that the user opened. */
  async function rememberAnswer(response: Response) {
    const pending = readPendingCompletion();
    const code = response.status === 204 ? null : (await readApiFailure(response))?.code;
    if (!pending || code === undefined) return;
    const answer = code === null ? "completed" : code === "stale_plan" ? "changed" : "failed";
    if (answer === "completed") forgetSession(plan.id);
    writePendingCompletion({ ...pending, answer, late: leftWithoutAnswerRef.current });
  }

  async function reconcileCompletion() {
    if (isLeaving()) return;
    try {
      const response = await fetch(`${PLANNED_WORKOUT_API_PATH}?expectedWorkoutId=${encodeURIComponent(plan.id)}`, {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
      const reconciliationRequestId = response.headers.get("X-Request-ID");
      if (!response.ok) throw new Error("RECONCILIATION_FAILED");
      const value: unknown = await response.json();
      const reconciliation = parseCompletionReconciliationResponse(value);
      if (!reconciliation) throw new Error("RECONCILIATION_INVALID");
      if (isLeaving()) return;

      switch (classifyCompletionReconciliation(reconciliation, plan.id, savedPlanRef.current.revision)) {
        case "completed":
          forgetSession(plan.id);
          setClientToastStatus("workout-completed");
          void openDashboard();
          return;
        case "changed":
          setClientToastStatus("workout-changed");
          void openDashboard();
          return;
        case "unchanged":
          resetCompletion("unchanged", reconciliationRequestId);
          return;
        case "indeterminate":
          resetCompletion("unconfirmed", reconciliationRequestId);
      }
    } catch {
      if (isLeaving()) return;
      resetCompletion("unconfirmed");
    }
  }

  async function submitCompletion() {
    setError(null);
    setRequestId(null);
    const { revision } = savedPlanRef.current;
    writePendingCompletion({ workoutId: plan.id, revision, sentAt: Date.now() });
    try {
      const response = await fetch(PLANNED_WORKOUT_API_PATH, {
        method: "PATCH",
        // The request must survive when the user leaves the page.
        keepalive: true,
        credentials: "same-origin",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          version: PLANNED_WORKOUT_MUTATION_VERSION,
          expectedWorkoutId: plan.id,
          expectedRevision: revision,
        }),
      });
      if (isLeaving()) {
        await rememberAnswer(response);
        return;
      }
      if (response.status === 204) {
        forgetSession(plan.id);
        void openDashboard();
        return;
      }

      const failure = await readApiFailure(response);
      if (!failure) {
        await reconcileCompletion();
        return;
      }
      if (failure.code === "stale_plan") {
        setClientToastStatus("workout-changed");
        void openDashboard();
        return;
      }
      resetCompletion(failure.code, failure.requestId);
    } catch {
      await reconcileCompletion();
    }
  }

  function clearError() {
    setError(null);
    setRequestId(null);
  }

  function openFinish() {
    if (mutationsLocked) return;
    clearError();
    const included = lanes ? lanes.filter(({ status }) => status === "done") : planItems;
    setIncludedIds(new Set(included.map(({ exerciseId }) => exerciseId)));
    setFinishing(true);
  }

  /** The plan on the server must have exactly the recorded exercises before its completion. */
  async function saveItems(items: ManualWorkoutDraftItem[]): Promise<boolean> {
    const recordedIds = new Set(items.map(({ exerciseId }) => exerciseId));
    // The note goes first. After a lost answer, the board then knows that the shorter plan is its own work.
    workout.update((session) => ({
      sentItems: items,
      // Before the start there is no progress yet, and an undo must still show the exercises that are left out.
      lanes: lanes
        ? session.lanes
        : session.lanes.map(
            (lane): Lane => ({ ...lane, status: recordedIds.has(lane.exerciseId) ? "done" : "skipped" }),
          ),
    }));
    const result = await saveRecordedPlan({
      workoutId: plan.id,
      revision: savedPlanRef.current.revision,
      items,
    });
    if (result.kind === "saved") {
      savedPlanRef.current = { revision: result.revision, items };
      workout.update(() => ({ revision: result.revision, sentItems: undefined }));
      return true;
    }
    if (!mountedRef.current) return false;
    if (result.kind === "changed") {
      setClientToastStatus("workout-changed");
      void openDashboard();
      return false;
    }
    setError({ action: "save", key: result.code });
    setRequestId(result.requestId);
    return false;
  }

  function complete(items: ManualWorkoutDraftItem[]) {
    setRecordedCount(items.length);
    setFinishing(false);
    dispatchCompletion({ type: "start", now: Date.now() });
  }

  async function record() {
    // A second tap can come before the next render, so the lock is not in the state.
    if (savingRef.current || completionStateRef.current.kind !== "idle") return;
    const items = selectRecordedItems(lanes ?? planItems, includedIds);
    if (items.length === 0) return;
    clearError();
    if (areDraftsEqual(items, savedPlanRef.current.items)) {
      complete(items);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    const saved = await saveItems(items);
    savingRef.current = false;
    // The user can leave during the save. The plan and the progress then stay, and nothing may be completed later.
    if (!mountedRef.current) return;
    setSaving(false);
    if (saved) complete(items);
  }

  async function handleDelete() {
    if (mutationsLocked) return;
    let leaving = false;
    setDeleting(true);
    setError(null);
    setRequestId(null);
    try {
      const response = await fetch(PLANNED_WORKOUT_API_PATH, {
        method: "DELETE",
        credentials: "same-origin",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          version: PLANNED_WORKOUT_MUTATION_VERSION,
          expectedWorkoutId: plan.id,
          expectedRevision: savedPlanRef.current.revision,
        }),
      });
      if (response.status === 204) {
        leaving = true;
        forgetSession(plan.id);
        void openDashboard();
        return;
      }
      const failure = await readApiFailure(response);
      if (!failure) throw new Error("UNEXPECTED_RESPONSE");
      if (failure.code === "stale_plan") {
        setClientToastStatus("workout-changed");
        leaving = true;
        void openDashboard();
        return;
      }
      setError({ action: "delete", key: failure.code });
      setRequestId(failure.requestId);
    } catch {
      setError({ action: "delete", key: "network" });
    } finally {
      // Stay locked until the new dashboard replaces this one, so a second tap cannot delete again.
      if (!leaving) setDeleting(false);
    }
  }

  const errorAlert = errorText && (
    <BoardNotice alert>
      {errorText}
      {requestId && (
        <span className="mt-1 block text-xs">
          {text.supportRequestId} {requestId}
        </span>
      )}
    </BoardNotice>
  );

  return (
    <LocaleProvider locale={locale}>
      <p aria-atomic="true" aria-live="polite" className="sr-only">
        {completionState.kind === "grace-period"
          ? text.completion.announcement
          : completionState.kind === "committing"
            ? text.completion.markingAnnouncement
            : ""}
      </p>

      <div className="relative">
        <WorkoutBoard
          title={text.origin[plan.origin]}
          created={
            <>
              {text.created} <time dateTime={plan.createdAt}>{formatCreatedAt(plan.createdAt, locale)}</time>
            </>
          }
          planItems={planItems}
          lanes={lanes}
          catalogue={catalogue}
          names={names}
          disabled={mutationsLocked}
          finishRef={markDoneRef}
          notices={
            <>
              {error?.action !== "save" && !confirmingDelete && errorAlert}
              {lanes && workout.changedElsewhere && <BoardNotice>{boardText.changedElsewhere}</BoardNotice>}
              {lanes && !workout.stored && <BoardNotice>{boardText.notStored}</BoardNotice>}
            </>
          }
          onStart={() => {
            clearError();
            workout.start();
          }}
          onLanesChange={(change) => {
            workout.update((session) => ({ lanes: change(session.lanes) }));
          }}
          onFinish={openFinish}
          onDelete={() => {
            clearError();
            setConfirmingDelete(true);
          }}
        />
        {completionState.kind !== "idle" && (
          <div
            aria-hidden="true"
            className="lane-enter bg-track absolute inset-0 z-30 flex flex-col justify-end px-4 pb-10 text-white sm:px-6"
          >
            <span className="type-numeral text-[11rem] sm:text-[20rem]">{recordedCount}</span>
            <span className="type-name mt-6 max-w-[14ch] text-4xl sm:text-6xl">
              {boardText.recording(recordedCount)}
            </span>
          </div>
        )}
      </div>

      <FinishSheet
        open={finishing}
        lanes={lanes ?? planItems.map((item): Lane => ({ ...item, status: "todo" }))}
        names={names}
        includedIds={includedIds}
        saving={saving}
        started={lanes !== null}
        error={error?.action === "save" && errorAlert}
        onToggle={(exerciseId) => {
          setIncludedIds((current) => {
            const next = new Set(current);
            if (!next.delete(exerciseId)) next.add(exerciseId);
            return next;
          });
        }}
        onRecord={() => {
          void record();
        }}
        onClear={() => {
          setFinishing(false);
          workout.clear();
        }}
        onClose={() => {
          setFinishing(false);
        }}
      />

      <dialog
        ref={dialogRef}
        aria-labelledby="delete-workout-title"
        aria-describedby="delete-workout-description"
        onCancel={(event) => {
          if (deleting || completionState.kind !== "idle") event.preventDefault();
          else setConfirmingDelete(false);
        }}
        onClose={() => {
          setConfirmingDelete(false);
        }}
        className="border-ink/15 text-ink backdrop:bg-ink/60 m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border bg-white p-5"
      >
        <p className="text-track-deep text-sm font-medium tracking-wide uppercase">{text.deleteDialog.eyebrow}</p>
        <h2 id="delete-workout-title" className="mt-2 text-2xl font-bold">
          {text.deleteDialog.title[plan.origin]}
        </h2>
        <p id="delete-workout-description" className="text-ink/70 mt-3 text-sm leading-6">
          {text.deleteDialog.description(plan.exercises.length)}
        </p>
        {error?.action === "delete" && errorAlert}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <button
            type="button"
            disabled={deleting}
            onClick={() => {
              void handleDelete();
            }}
            className="bg-track-deep inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-45"
          >
            {deleting && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
            {deleting ? text.deleteDialog.deleting : text.deleteDialog.confirm}
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => {
              setConfirmingDelete(false);
            }}
            className="border-ink/15 text-ink min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-45"
          >
            {text.deleteDialog.cancel}
          </button>
        </div>
      </dialog>
    </LocaleProvider>
  );
}
