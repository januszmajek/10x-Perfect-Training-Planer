import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { ChevronUp, Clock3, Replace, SkipForward, X } from "lucide-react";
import { LocaleProvider } from "@/components/i18n";
import { useWorkoutSession } from "@/components/hooks/useWorkoutSession";
import { ExercisePicker } from "@/components/workouts/session/ExercisePicker";
import { FinishView } from "@/components/workouts/session/FinishView";
import { FocusCard } from "@/components/workouts/session/FocusCard";
import { PlanSheet } from "@/components/workouts/session/PlanSheet";
import { finishWorkout, toSavedPlan, type FinishErrorCode } from "@/lib/finish-workout";
import { getMuscleLabel } from "@/lib/i18n/labels";
import type { Locale } from "@/lib/i18n/locale";
import { planMessages } from "@/lib/i18n/messages/plan";
import { sessionMessages } from "@/lib/i18n/messages/session";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import { openDashboard } from "@/lib/open-dashboard";
import { forgetPendingCompletion, readPendingCompletion, watchPendingCompletion } from "@/lib/pending-completion";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";
import type { RecoveryAwareCatalogueExercise } from "@/lib/recovery-aware-catalogue";
import { setClientToastStatus } from "@/lib/toast-notifications";
import {
  addToSession,
  currentItem,
  doLater,
  doNow,
  forgetSession,
  moveInQueue,
  nextItem,
  recordedItems,
  replaceInSession,
  setStatus,
  type WorkoutSession,
} from "@/lib/workout-session";
import { cn } from "@/lib/utils";

interface Props {
  plan: CurrentPlannedWorkout;
  catalogue: RecoveryAwareCatalogueExercise[];
  locale: Locale;
}

type Panel = "plan" | "replace" | "add";

const SWIPE_UP_PX = 24;

function isFinishPending(workoutId: string): boolean {
  return typeof window !== "undefined" && readPendingCompletion()?.workoutId === workoutId;
}

export default function WorkoutSessionView({ plan, catalogue, locale }: Props) {
  const text = sessionMessages[locale];
  const { ready, session, stored, changedElsewhere, update, follow } = useWorkoutSession(plan);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [lastPicker, setLastPicker] = useState<"replace" | "add">("replace");
  // The page can open again while the request to finish is still on its way.
  const [finishing, setFinishing] = useState(() => isFinishPending(plan.id));
  const [saving, setSaving] = useState(finishing);
  const [error, setError] = useState<{ code: FinishErrorCode; requestId: string | null } | null>(null);
  const [event, setEvent] = useState<{ message: string; before: WorkoutSession | null } | null>(null);
  const [from, setFrom] = useState<"left" | "right">("right");
  const savedPlanRef = useRef(toSavedPlan(plan));
  const savingRef = useRef(saving);
  const hintStartRef = useRef<number | null>(null);

  const exercisesById = useMemo(() => new Map(catalogue.map((exercise) => [exercise.id, exercise])), [catalogue]);
  const plannedNames = useMemo(
    () => new Map(plan.exercises.map(({ exerciseId, name }) => [exerciseId, name])),
    [plan.exercises],
  );
  const usedIds = useMemo(() => new Set(session.items.map(({ exerciseId }) => exerciseId)), [session.items]);
  const nameOf = (exerciseId: string) =>
    exercisesById.get(exerciseId)?.name ??
    plannedNames.get(exerciseId) ??
    workoutsMessages[locale].draft.unknownExercise;

  const current = currentItem(session);
  const next = nextItem(session);
  const settledCount = session.items.filter(({ status }) => status !== "todo").length;
  const doneCount = recordedItems(session).length;
  const currentExercise = current ? exercisesById.get(current.exerciseId) : undefined;

  useEffect(() => {
    if (!isFinishPending(plan.id)) return;
    let active = true;
    void watchPendingCompletion()?.then(({ kind }) => {
      if (!active) return;
      if (kind === "completed") {
        forgetSession();
        void openDashboard();
        return;
      }
      savingRef.current = false;
      setSaving(false);
    });
    return () => {
      active = false;
    };
  }, [plan.id]);

  function change(nextSession: WorkoutSession, message: string, side: "left" | "right" = "right") {
    if (nextSession === session) return;
    setFrom(side);
    setError(null);
    setEvent({ message, before: session });
    update(nextSession);
  }

  function skip() {
    if (current)
      change(setStatus(session, current.exerciseId, "skipped"), text.events.skipped(nameOf(current.exerciseId)));
  }

  function later() {
    if (current) change(doLater(session), text.events.later(nameOf(current.exerciseId)));
  }

  function undo() {
    if (!event?.before) return;
    setFrom("left");
    // The plan can have a new revision since then.
    update({ ...event.before, revision: session.revision });
    setEvent({ message: text.undone, before: null });
  }

  function openPicker(kind: "replace" | "add") {
    setLastPicker(kind);
    setPanel(kind);
  }

  function pick(exerciseId: string) {
    const name = nameOf(exerciseId);
    if (panel === "add") change(addToSession(session, exerciseId), text.events.added(name));
    else if (current) change(replaceInSession(session, current.exerciseId, exerciseId), text.events.replaced(name));
    setPanel(null);
  }

  async function finish() {
    const recorded = recordedItems(session);
    // State is too late for a second tap in the same frame.
    if (savingRef.current || recorded.length === 0) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    const result = await finishWorkout(savedPlanRef.current, recorded, (saved) => {
      savedPlanRef.current = saved;
      // After a reload the smaller plan must count as the own one. What was skipped is still on this device.
      update({ ...session, revision: saved.revision });
    });
    if (result.kind === "completed" || result.kind === "gone") {
      forgetSession();
      forgetPendingCompletion();
      if (result.kind === "gone") setClientToastStatus("workout-changed");
      else setClientToastStatus("workout-completed");
      // Stay locked until the dashboard replaces this page.
      await openDashboard();
      return;
    }
    savingRef.current = false;
    setSaving(false);
    if (result.kind === "edited") {
      savedPlanRef.current = toSavedPlan(result.plan);
      setEvent(null);
      follow(result.plan);
      return;
    }
    setError({ code: result.code, requestId: result.requestId });
  }

  function endHintSwipe(pointer: PointerEvent) {
    if (hintStartRef.current !== null && hintStartRef.current - pointer.clientY > SWIPE_UP_PX) setPanel("plan");
    hintStartRef.current = null;
  }

  if (!ready) return <div className="min-h-dvh" />;

  const notice = !stored ? text.noStorage : changedElsewhere ? text.changedElsewhere : null;
  const noticeLine = notice && (
    <p role="status" className="bg-card text-caution mt-2 rounded-2xl px-4 py-3 text-sm leading-snug">
      {notice}
    </p>
  );

  if (!current || finishing) {
    return (
      <LocaleProvider locale={locale}>
        {noticeLine && <div className="mx-auto max-w-lg px-5 pt-[env(safe-area-inset-top)]">{noticeLine}</div>}
        <FinishView
          session={session}
          nameOf={nameOf}
          saving={saving}
          error={error}
          onToggle={(exerciseId, recorded) => {
            // The list keeps its order here, so a row does not run away from the finger.
            setError(null);
            setFinishing(true);
            update({
              ...session,
              items: session.items.map((item) =>
                item.exerciseId === exerciseId ? { ...item, status: recorded ? "done" : "skipped" } : item,
              ),
            });
          }}
          onConfirm={() => void finish()}
          onBack={() => {
            setFinishing(false);
          }}
          onKeep={() => {
            forgetSession();
            void openDashboard();
          }}
        />
      </LocaleProvider>
    );
  }

  const quiet =
    "press flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-2xl text-foreground disabled:opacity-35";

  return (
    <LocaleProvider locale={locale}>
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-5 pt-[env(safe-area-inset-top)]">
        <header className="flex items-center gap-3 pt-1">
          <a
            href="/dashboard"
            aria-label={text.close}
            className="press text-muted-foreground -ml-3 inline-flex size-12 shrink-0 items-center justify-center rounded-full"
          >
            <X aria-hidden="true" className="size-6" />
          </a>
          <div
            role="img"
            aria-label={text.progress(doneCount, settledCount - doneCount, session.items.length)}
            className="flex flex-1 gap-1"
          >
            {session.items.map((item) => (
              <span
                key={item.exerciseId}
                className={cn(
                  "h-1 flex-1 rounded-full",
                  item.status === "done" ? "bg-primary" : item === current ? "bg-foreground/60" : "bg-muted",
                  item.status === "skipped" && "opacity-50",
                )}
              />
            ))}
          </div>
          <span className="text-muted-foreground min-w-12 text-right text-sm tabular-nums">
            {text.position(settledCount + 1, session.items.length)}
          </span>
        </header>

        {/* This line always has its height, so Undo never moves the exercise. */}
        <div className="text-muted-foreground flex h-12 items-center justify-between gap-3 text-sm">
          <p role="status" className="min-w-0 truncate">
            {event?.message}
          </p>
          {event?.before && (
            <button
              type="button"
              onClick={undo}
              className="press text-primary -mr-3 min-h-12 shrink-0 rounded-lg px-3 font-semibold"
            >
              {text.undo}
            </button>
          )}
        </div>
        {noticeLine}

        <FocusCard
          key={current.exerciseId}
          from={from}
          leftLabel={text.skip}
          rightLabel={text.later}
          onSwipeLeft={skip}
          onSwipeRight={next ? later : null}
        >
          <p className="text-muted-foreground text-base">
            {currentExercise?.muscles
              .filter(({ role }) => role === "primary")
              .map(({ code, name }) => getMuscleLabel(locale, code, name))
              .join(" · ")}
          </p>
          <h1
            className={cn(
              "mt-2 line-clamp-5 pb-[0.12em] font-medium tracking-[-0.03em] text-balance wrap-break-word",
              nameOf(current.exerciseId).length > 42 ? "text-4xl/[1.05]" : "text-[2.9rem]/[1.02]",
            )}
          >
            {nameOf(current.exerciseId)}
          </h1>
          <p className="text-muted-foreground mt-4 flex items-baseline gap-2 text-lg tabular-nums">
            <span className="text-foreground text-3xl font-medium">{current.sets}</span> {text.sets(current.sets)}
            <span aria-hidden="true" className="px-1">
              ×
            </span>
            <span className="text-foreground text-3xl font-medium">{current.reps}</span> {text.reps(current.reps)}
          </p>
        </FocusCard>

        <div className="grid grid-cols-3 gap-2 pb-2">
          <button type="button" onClick={skip} className={quiet}>
            <SkipForward aria-hidden="true" className="text-muted-foreground size-5" /> {text.skip}
          </button>
          <button type="button" onClick={later} disabled={!next} className={quiet}>
            <Clock3 aria-hidden="true" className="text-muted-foreground size-5" /> {text.later}
          </button>
          <button
            type="button"
            onClick={() => {
              openPicker("replace");
            }}
            className={quiet}
          >
            <Replace aria-hidden="true" className="text-muted-foreground size-5" /> {text.replace}
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            change(setStatus(session, current.exerciseId, "done"), text.events.done(nameOf(current.exerciseId)));
          }}
          className="press bg-primary text-primary-foreground min-h-18 w-full shrink-0 rounded-3xl text-xl font-semibold"
        >
          {text.done}
        </button>

        {/* The top edge of the plan. Tap it or pull it up. */}
        <button
          type="button"
          onPointerDown={(pointer) => {
            hintStartRef.current = pointer.clientY;
            pointer.currentTarget.setPointerCapture(pointer.pointerId);
          }}
          onPointerUp={endHintSwipe}
          onPointerCancel={() => {
            hintStartRef.current = null;
          }}
          onClick={() => {
            setPanel("plan");
          }}
          className="bg-card -mx-5 mt-4 flex shrink-0 touch-none items-center gap-3 rounded-t-3xl px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="text-muted-foreground block text-sm">{next ? text.next : text.last}</span>
            <span className="block truncate">
              {next ? nameOf(next.exerciseId) : planMessages[locale].exerciseListLabel}
            </span>
          </span>
          <span className="text-primary inline-flex items-center gap-1 font-medium">
            {text.plan} <ChevronUp aria-hidden="true" className="size-5" />
          </span>
        </button>
      </div>

      <PlanSheet
        open={panel === "plan"}
        session={session}
        nameOf={nameOf}
        onClose={() => {
          setPanel(null);
        }}
        onDoNow={(exerciseId) => {
          change(doNow(session, exerciseId), text.events.moved(nameOf(exerciseId), 1));
          setPanel(null);
        }}
        onMove={(start, end) => {
          const moved = session.items.filter(({ status }) => status === "todo")[start];
          change(moveInQueue(session, start, end), text.events.moved(nameOf(moved.exerciseId), end + 1));
        }}
        onAdd={() => {
          openPicker("add");
        }}
        onFinish={() => {
          setPanel(null);
          setError(null);
          setFinishing(true);
        }}
      />
      <ExercisePicker
        open={panel === "replace" || panel === "add"}
        target={lastPicker === "replace" ? (currentExercise ?? null) : null}
        catalogue={catalogue}
        usedIds={usedIds}
        onPick={pick}
        onClose={() => {
          setPanel(null);
        }}
      />
    </LocaleProvider>
  );
}
