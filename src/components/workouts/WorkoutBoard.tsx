import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { Plus } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { useLaneMotion } from "@/components/hooks/useLaneMotion";
import BoardLane, { Prescription, staggerOffset } from "@/components/workouts/BoardLane";
import ExercisePicker from "@/components/workouts/ExercisePicker";
import { boardMessages } from "@/lib/i18n/messages/board";
import { planMessages } from "@/lib/i18n/messages/plan";
import { cn } from "@/lib/utils";
import {
  createDraftItem,
  MAX_WORKOUT_EXERCISES,
  type CatalogueExercise,
  type ManualWorkoutDraftItem,
} from "@/lib/manual-workout-builder";
import {
  addLane,
  bringLaneToFront,
  getCurrentIndex,
  getNextIndex,
  moveLane,
  replaceLane,
  sendLaneToBack,
  setLaneStatus,
  type Lane,
  type LaneStatus,
} from "@/lib/workout-session";

interface Props {
  title: string;
  created: ReactNode;
  planItems: readonly ManualWorkoutDraftItem[];
  /** The lanes of the workout in progress, or null before the start. */
  lanes: readonly Lane[] | null;
  catalogue: readonly CatalogueExercise[];
  names: ReadonlyMap<string, string>;
  notices: ReactNode;
  disabled: boolean;
  /** The button that finishes the workout. It gets the focus after an undo. */
  finishRef: Ref<HTMLButtonElement>;
  onStart: () => void;
  onLanesChange: (change: (lanes: readonly Lane[]) => Lane[]) => void;
  onFinish: () => void;
  onDelete: () => void;
}

const quietAction =
  "press inline-flex min-h-11 items-center rounded-sm text-left font-bold underline decoration-white/50 decoration-2 underline-offset-4 hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45";

export default function WorkoutBoard({
  title,
  created,
  planItems,
  lanes,
  catalogue,
  names,
  notices,
  disabled,
  finishRef,
  onStart,
  onLanesChange,
  onFinish,
  onDelete,
}: Props) {
  const locale = useLocale();
  const text = boardMessages[locale];
  const planText = planMessages[locale];
  const [expandedId, setExpandedId] = useState<string | null>(null);
  /** The exercise that the picker replaces, or "add" for a new lane. */
  const [picking, setPicking] = useState<string | null>(null);
  const [fromStart, setFromStart] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const focusCurrent = useRef(false);
  const exercisesById = useMemo(() => new Map(catalogue.map((exercise) => [exercise.id, exercise])), [catalogue]);
  const running = lanes ?? [];
  const usedIds = new Set(running.map(({ exerciseId }) => exerciseId));
  const currentIndex = getCurrentIndex(running);
  const nextIndex = getNextIndex(running);
  const doneCount = running.filter(({ status }) => status === "done").length;
  const skippedCount = running.filter(({ status }) => status === "skipped").length;
  const finished = running.length > 0 && currentIndex < 0;
  const nameOf = (id: string) => names.get(id) ?? "";

  const { listRef, capture, getHandleProps } = useLaneMotion({
    firstIndex: Math.max(currentIndex, 0),
    onMove: (from, to) => {
      const { exerciseId } = running[from];
      change((current) => moveLane(current, from, to));
      setAnnouncement(text.announce.moved(nameOf(exerciseId), to + 1, running.length));
    },
  });

  // The button that had the focus is gone when its lane closes. The next button in the same place gets the focus.
  useEffect(() => {
    if (!focusCurrent.current) return;
    focusCurrent.current = false;
    const target = listRef.current?.querySelector<HTMLElement>("[data-current] button");
    target?.focus({ preventScroll: true });
  }, [currentIndex, lanes, listRef]);

  function change(next: (current: readonly Lane[]) => Lane[]) {
    capture();
    setExpandedId(null);
    setPicking(null);
    onLanesChange(next);
  }

  function announceWithCurrent(message: string, next: readonly Lane[]) {
    const current = next.at(getCurrentIndex(next));
    setAnnouncement(
      getCurrentIndex(next) < 0 || !current
        ? `${message} ${text.allDone}`
        : `${message} ${text.announce.current(nameOf(current.exerciseId))}`,
    );
  }

  function setStatus(exerciseId: string, status: LaneStatus) {
    const next = setLaneStatus(running, exerciseId, status);
    focusCurrent.current = listRef.current?.contains(document.activeElement) ?? false;
    change((current) => setLaneStatus(current, exerciseId, status));
    announceWithCurrent(
      status === "done"
        ? text.announce.done(nameOf(exerciseId))
        : status === "skipped"
          ? text.announce.skipped(nameOf(exerciseId))
          : "",
      next,
    );
  }

  function reorder(exerciseId: string, move: (current: readonly Lane[], id: string) => Lane[]) {
    const next = move(running, exerciseId);
    focusCurrent.current = listRef.current?.contains(document.activeElement) ?? false;
    change((current) => move(current, exerciseId));
    announceWithCurrent("", next);
  }

  function closePicker() {
    capture();
    setPicking(null);
  }

  const header = (
    <header className="flex flex-wrap items-end justify-between gap-4 px-4 pt-3 pb-3 text-white sm:px-6 sm:pt-4 sm:pb-4">
      {lanes ? (
        <p className="flex items-baseline gap-2">
          <span className="sr-only">{text.score(doneCount, running.length)}</span>
          <span
            aria-hidden="true"
            className={cn(
              "type-numeral whitespace-nowrap sm:text-6xl",
              running.length > 9 ? "text-4xl" : "text-[2.75rem]",
            )}
          >
            {doneCount}
            <span className="mr-[0.14em] ml-[0.1em] inline-block h-[0.74em] w-[0.09em] -skew-x-12 bg-white" />
            {running.length}
          </span>
          <span aria-hidden="true" className="text-sm font-bold sm:text-lg">
            {text.scoreDone}
          </span>
        </p>
      ) : null}
      <div className={lanes ? "min-w-0 text-right" : "min-w-0"}>
        <h2 className={lanes ? "type-name text-base sm:text-2xl" : "type-name text-3xl sm:text-6xl"}>{title}</h2>
        {lanes ? (
          skippedCount > 0 && (
            <p className="mt-1 text-sm leading-none font-semibold">{text.scoreSkipped(skippedCount)}</p>
          )
        ) : (
          <p className="mt-1 text-sm leading-tight font-medium">{created}</p>
        )}
      </div>
      {lanes ? null : (
        <span aria-hidden="true" className="type-numeral text-[3.5rem] sm:text-[7rem]">
          {planItems.length}
        </span>
      )}
    </header>
  );

  return (
    <section className="bg-track flex min-h-[calc(100dvh-3.25rem-env(safe-area-inset-top))] flex-col text-white sm:min-h-dvh">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {header}
      {notices}

      {lanes ? (
        <ol ref={listRef} aria-label={text.lanesLabel} className="border-b-2 border-white">
          {running.map((lane, index) => {
            const isCurrent = index === currentIndex;
            const position = isCurrent ? "current" : index === nextIndex ? "next" : "queued";
            return (
              <BoardLane
                key={lane.exerciseId}
                lane={lane}
                name={nameOf(lane.exerciseId)}
                number={index + 1}
                position={position}
                expanded={expandedId === lane.exerciseId}
                disabled={disabled}
                fromStart={fromStart}
                canMoveUp={index > currentIndex}
                canMoveDown={index < running.length - 1}
                handleProps={getHandleProps(index)}
                picker={
                  picking === lane.exerciseId && !disabled ? (
                    <ExercisePicker
                      catalogue={catalogue}
                      target={exercisesById.get(lane.exerciseId) ?? null}
                      targetName={nameOf(lane.exerciseId)}
                      usedIds={usedIds}
                      onSelect={(replacementId) => {
                        change((current) => replaceLane(current, lane.exerciseId, replacementId));
                        setAnnouncement(text.announce.swapped(nameOf(lane.exerciseId), nameOf(replacementId)));
                      }}
                      onClose={closePicker}
                    />
                  ) : null
                }
                onToggle={() => {
                  capture();
                  setPicking(null);
                  setExpandedId((current) => (current === lane.exerciseId ? null : lane.exerciseId));
                }}
                onDone={() => {
                  setStatus(lane.exerciseId, "done");
                }}
                onSkip={() => {
                  setStatus(lane.exerciseId, "skipped");
                }}
                onBringBack={() => {
                  setStatus(lane.exerciseId, "todo");
                }}
                onLater={() => {
                  reorder(lane.exerciseId, sendLaneToBack);
                }}
                onNow={() => {
                  reorder(lane.exerciseId, bringLaneToFront);
                }}
                onSwap={() => {
                  capture();
                  setExpandedId(null);
                  setPicking(lane.exerciseId);
                }}
                onMove={(step) => {
                  capture();
                  onLanesChange((current) => moveLane(current, index, index + step));
                  setAnnouncement(text.announce.moved(nameOf(lane.exerciseId), index + step + 1, running.length));
                }}
              />
            );
          })}
        </ol>
      ) : (
        <ol ref={listRef} aria-label={planText.exerciseListLabel} className="border-b-2 border-white">
          {planItems.map((item, index) => (
            <li key={item.exerciseId} data-lane={item.exerciseId} className="lane">
              <div
                style={{ marginLeft: staggerOffset(index) }}
                className="flex min-h-14 items-stretch pr-4 pl-4 sm:min-h-16 sm:pr-6 sm:pl-6"
              >
                <span aria-hidden="true" className="w-1.5 shrink-0 bg-white" />
                <span
                  aria-hidden="true"
                  className="type-numeral flex w-[1.75em] shrink-0 items-center pl-2.5 text-[2rem] sm:text-[2.5rem]"
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 self-center py-1.5 pr-2">
                  <span className="type-name line-clamp-2 text-lg sm:text-2xl">{nameOf(item.exerciseId)}</span>
                </span>
                <Prescription sets={item.sets} reps={item.reps} className="self-center text-xl sm:text-3xl" />
              </div>
            </li>
          ))}
        </ol>
      )}

      {finished && <p className="type-name px-4 py-5 text-3xl sm:px-6 sm:text-5xl">{text.allDone}</p>}

      {picking === "add" && lanes && !disabled && (
        <ExercisePicker
          catalogue={catalogue}
          target={null}
          usedIds={usedIds}
          onSelect={(exerciseId) => {
            change((current) => addLane(current, createDraftItem(exerciseId)));
            setAnnouncement(text.announce.added(nameOf(exerciseId)));
          }}
          onClose={closePicker}
        />
      )}

      {lanes ? (
        <div className="bg-track sticky bottom-0 z-20 mt-auto flex gap-2 border-t-2 border-white px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-3">
          <button
            type="button"
            disabled={disabled || running.length >= MAX_WORKOUT_EXERCISES}
            aria-expanded={picking === "add"}
            onClick={() => {
              setExpandedId(null);
              setPicking((current) => (current === "add" ? null : "add"));
            }}
            className="press type-name inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-sm border-2 border-white text-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-45 sm:max-w-60"
          >
            <Plus aria-hidden="true" className="size-5" strokeWidth={3} />
            {text.add}
          </button>
          <button
            ref={finishRef}
            type="button"
            disabled={disabled}
            onClick={onFinish}
            className={cn(
              "press type-name inline-flex min-h-12 flex-[1.6] items-center justify-center rounded-sm border-2 border-white text-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-45 sm:max-w-96",
              finished && "text-ink bg-white",
            )}
          >
            {text.finish}
          </button>
        </div>
      ) : (
        <div className="bg-track sticky bottom-0 z-20 mt-auto px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-6">
          <div className="grid grid-cols-2 gap-x-4 sm:flex sm:gap-x-8">
            <a
              href="/workouts/edit"
              aria-disabled={disabled}
              tabIndex={disabled ? -1 : undefined}
              onClick={(event) => {
                if (disabled) event.preventDefault();
              }}
              className={quietAction}
            >
              {planText.editWorkout}
            </a>
            <button ref={finishRef} type="button" disabled={disabled} onClick={onFinish} className={quietAction}>
              {planText.markDone}
            </button>
            <a
              href="/workouts/new"
              aria-disabled={disabled}
              tabIndex={disabled ? -1 : undefined}
              onClick={(event) => {
                if (disabled) event.preventDefault();
              }}
              className={quietAction}
            >
              {planText.buildReplacement}
            </a>
            <button type="button" disabled={disabled} onClick={onDelete} className={quietAction}>
              {planText.deleteWorkout}
            </button>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              capture();
              setFromStart(true);
              focusCurrent.current = true;
              onStart();
            }}
            className="press text-ink mt-2 flex min-h-16 w-full items-center justify-center rounded-sm bg-white px-4 text-2xl font-black tracking-tight [font-stretch:112%] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-45 sm:max-w-xl sm:text-3xl"
          >
            {text.start}
          </button>
        </div>
      )}
    </section>
  );
}
