import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { TransitionBeforePreparationEvent } from "astro:transitions/client";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { LocaleProvider } from "@/components/i18n";
import { formatDate } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/locale";
import { planMessages } from "@/lib/i18n/messages/plan";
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
import { useStoredSession } from "@/components/hooks/useStoredSession";
import { sessionMessages } from "@/lib/i18n/messages/session";
import { currentItem, forgetSession } from "@/lib/workout-session";
import { cn } from "@/lib/utils";
import { openDashboard } from "@/lib/open-dashboard";
import {
  classifyCompletionReconciliation,
  parseCompletionReconciliationResponse,
  PLANNED_WORKOUT_API_PATH,
} from "@/lib/planned-workout-client";
import { PLANNED_WORKOUT_MUTATION_VERSION } from "@/lib/planned-workout-mutation";
import type { CurrentPlannedWorkout, WorkoutErrorCode } from "@/lib/planned-workouts";
import { setClientToastStatus } from "@/lib/toast-notifications";

interface Props {
  plan: CurrentPlannedWorkout;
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
  | { action: "delete"; key: keyof PlanTexts["deleteDialog"]["errors"] };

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

export default function PlannedWorkoutSummary({ plan, locale }: Props) {
  const text = planMessages[locale];
  const sessionText = sessionMessages[locale].dashboard;
  const session = useStoredSession(plan.id);
  const marked = session?.items.filter(({ status }) => status !== "todo").length ?? 0;
  const quiet =
    "press inline-flex min-h-11 items-center rounded-lg text-sm font-medium disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45";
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
  const mutationsLocked = completionState.kind !== "idle" || deleting;
  const errorText =
    error && (error.action === "completion" ? text.completion.errors[error.key] : text.deleteDialog.errors[error.key]);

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
    return () => {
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

      switch (classifyCompletionReconciliation(reconciliation, plan.id, plan.revision)) {
        case "completed":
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
    writePendingCompletion({ workoutId: plan.id, revision: plan.revision, sentAt: Date.now() });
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
          expectedRevision: plan.revision,
        }),
      });
      if (isLeaving()) {
        await rememberAnswer(response);
        return;
      }
      if (response.status === 204) {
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
          expectedRevision: plan.revision,
        }),
      });
      if (response.status === 204) {
        leaving = true;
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

  return (
    <LocaleProvider locale={locale}>
      <p aria-atomic="true" aria-live="polite" className="sr-only">
        {completionState.kind === "grace-period"
          ? text.completion.announcement
          : completionState.kind === "committing"
            ? text.completion.markingAnnouncement
            : ""}
      </p>

      <div className={cn("planned-workout-transition", completionState.kind !== "idle" && "is-collapsed")}>
        <section className="flex min-h-[calc(100dvh-5rem)] flex-col sm:min-h-0">
          {marked > 0 && session ? (
            <div className="pt-[12vh] sm:pt-0">
              <p className="text-muted-foreground">
                {sessionText.inProgress} · {sessionText.marked(marked, session.items.length)}
              </p>
              <h2 className="mt-2 text-4xl/[1.05] font-medium tracking-tight text-balance wrap-break-word">
                {plan.exercises.find(({ exerciseId }) => exerciseId === currentItem(session)?.exerciseId)?.name ??
                  text.origin[plan.origin]}
              </h2>
            </div>
          ) : (
            <div>
              <h2 className="text-4xl leading-none font-medium tracking-tight text-balance">
                {text.origin[plan.origin]}
              </h2>
              <p className="text-muted-foreground mt-3">
                {text.created} <time dateTime={plan.createdAt}>{formatCreatedAt(plan.createdAt, locale)}</time>
              </p>
            </div>
          )}

          {/* During a workout the plan on this device is the true one. It is one tap away, behind the button. */}
          {marked === 0 && (
            <ol className="mt-5" aria-label={text.exerciseListLabel}>
              {plan.exercises.map((exercise) => (
                <li key={exercise.exerciseId} className="border-border border-b py-3">
                  <p className="text-lg leading-snug font-medium wrap-break-word">{exercise.name}</p>
                  <p className="text-muted-foreground text-sm tabular-nums">
                    {text.prescription(exercise.sets, exercise.reps)}
                  </p>
                </li>
              ))}
            </ol>
          )}

          <div className="mt-3 flex flex-wrap gap-x-6">
            {marked > 0 ? (
              <button
                type="button"
                disabled={mutationsLocked}
                onClick={forgetSession}
                className={cn(quiet, "text-primary")}
              >
                {sessionText.startOver}
              </button>
            ) : (
              <>
                <a
                  href="/workouts/edit"
                  aria-disabled={mutationsLocked}
                  tabIndex={mutationsLocked ? -1 : undefined}
                  onClick={(event) => {
                    if (mutationsLocked) event.preventDefault();
                  }}
                  className={cn(quiet, "text-primary")}
                >
                  {text.editWorkout}
                </a>
                <button
                  ref={markDoneRef}
                  type="button"
                  disabled={mutationsLocked}
                  onClick={() => {
                    setError(null);
                    setRequestId(null);
                    dispatchCompletion({ type: "start", now: Date.now() });
                  }}
                  className={cn(quiet, "text-primary")}
                >
                  {text.markDone}
                </button>
                <a
                  href="/workouts/new"
                  aria-disabled={mutationsLocked}
                  tabIndex={mutationsLocked ? -1 : undefined}
                  onClick={(event) => {
                    if (mutationsLocked) event.preventDefault();
                  }}
                  className={cn(quiet, "text-primary")}
                >
                  {text.buildReplacement}
                </a>
              </>
            )}
            <button
              type="button"
              disabled={mutationsLocked}
              onClick={() => {
                setError(null);
                setRequestId(null);
                setConfirmingDelete(true);
              }}
              className={cn(quiet, "text-destructive")}
            >
              {text.deleteWorkout}
            </button>
          </div>

          <div className="bg-background sticky bottom-0 z-10 -mx-4 mt-auto px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {errorText && (
              <div role="alert" className="text-destructive mb-3 text-sm leading-snug">
                {errorText}
                {requestId && (
                  <span className="mt-1 block text-xs">
                    {text.supportRequestId} {requestId}
                  </span>
                )}
              </div>
            )}
            <a
              href="/workouts/session"
              aria-disabled={mutationsLocked}
              tabIndex={mutationsLocked ? -1 : undefined}
              onClick={(event) => {
                if (mutationsLocked) event.preventDefault();
              }}
              className="press bg-primary text-primary-foreground flex min-h-18 items-center justify-center rounded-3xl px-5 text-xl font-semibold"
            >
              {marked > 0 ? sessionText.resume : sessionText.start}
            </a>
          </div>
        </section>
      </div>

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
        className="border-border bg-popover text-foreground backdrop:bg-scrim m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border p-5"
      >
        <p className="text-destructive text-sm font-medium tracking-wide uppercase">{text.deleteDialog.eyebrow}</p>
        <h2 id="delete-workout-title" className="mt-2 text-2xl font-bold">
          {text.deleteDialog.title[plan.origin]}
        </h2>
        <p id="delete-workout-description" className="text-muted-foreground mt-3 text-sm leading-6">
          {text.deleteDialog.description(plan.exercises.length)}
        </p>
        {errorText && (
          <div
            role="alert"
            className="border-destructive/35 bg-destructive/8 text-destructive mt-4 rounded-xl border px-4 py-3 text-sm"
          >
            {errorText}
            {requestId && (
              <span className="text-destructive mt-1 block text-xs">
                {text.supportRequestId} {requestId}
              </span>
            )}
          </div>
        )}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <button
            type="button"
            disabled={deleting}
            onClick={() => {
              void handleDelete();
            }}
            className="bg-destructive text-destructive-foreground inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-45"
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
            className="border-border text-foreground min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-45"
          >
            {text.deleteDialog.cancel}
          </button>
        </div>
      </dialog>
    </LocaleProvider>
  );
}
