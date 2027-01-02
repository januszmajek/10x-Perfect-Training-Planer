import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Replace, Trash2, X } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { useLaneMotion } from "@/components/hooks/useLaneMotion";
import { boardMessages } from "@/lib/i18n/messages/board";
import { commonMessages } from "@/lib/i18n/messages/common";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import { cn } from "@/lib/utils";
import {
  MAX_REPS,
  MAX_SETS,
  MAX_WORKOUT_EXERCISES,
  MIN_REPS,
  MIN_SETS,
  type CatalogueExercise,
  type ManualWorkoutDraftItem,
} from "@/lib/manual-workout-builder";

export interface RerollSelectionControls {
  selectedIds: ReadonlySet<string>;
  onToggle: (exerciseId: string) => void;
}

interface Props {
  draft: ManualWorkoutDraftItem[];
  exercisesById: ReadonlyMap<string, CatalogueExercise>;
  replacingIndex: number | null;
  replacingExerciseName: string | null;
  pending: boolean;
  draftValid: boolean;
  saveLabel: string;
  rerollSelection?: RerollSelectionControls;
  notices?: ReactNode;
  aiControls?: ReactNode;
  /** The panel is a sheet over the catalogue. */
  sheet?: { headerProps: React.HTMLAttributes<HTMLElement>; onClose: () => void };
  onCancelReplace: () => void;
  onToggleReplace: (index: number) => void;
  onUpdateItem: (index: number, update: Partial<ManualWorkoutDraftItem>) => void;
  onMoveItem: (index: number, direction: "up" | "down") => void;
  onReorderItem?: (from: number, to: number) => void;
  onRemoveItem: (index: number, exerciseId: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

const iconButton =
  "press inline-flex size-11 shrink-0 items-center justify-center rounded-sm hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-40";
const numberInput =
  "type-numeral h-11 w-14 rounded-sm border-2 border-transparent bg-white px-1 text-center text-xl leading-none text-ink [appearance:textfield] focus-visible:border-ink focus-visible:outline-2 focus-visible:outline-white aria-invalid:border-ink aria-invalid:bg-ink aria-invalid:text-white [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

export default function WorkoutDraftPanel({
  draft,
  exercisesById,
  replacingIndex,
  replacingExerciseName,
  pending,
  draftValid,
  saveLabel,
  rerollSelection,
  notices,
  aiControls,
  sheet,
  onCancelReplace,
  onToggleReplace,
  onUpdateItem,
  onMoveItem,
  onReorderItem,
  onRemoveItem,
  onSave,
  onCancel,
}: Props) {
  const locale = useLocale();
  const text = workoutsMessages[locale].draft;
  const boardText = boardMessages[locale];
  const saving = workoutsMessages[locale].saving;
  const { listRef, capture, getHandleProps } = useLaneMotion({
    onMove: (from, to) => {
      onReorderItem?.(from, to);
    },
  });

  return (
    <section className="bg-track flex h-full min-h-0 min-w-0 flex-col text-white">
      <header {...sheet?.headerProps} className={cn("shrink-0 px-4 pt-4 pb-3", sheet && "touch-none")}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="type-name text-2xl">{text.heading}</h2>
          {sheet ? (
            <button
              type="button"
              aria-label={boardText.dock.close}
              onClick={sheet.onClose}
              className={cn(iconButton, "-my-2 -mr-2.5")}
            >
              <ChevronDown aria-hidden="true" className="size-6" strokeWidth={3} />
            </button>
          ) : null}
        </div>
        <p className="mt-1 text-sm font-medium">{text.selected(draft.length, MAX_WORKOUT_EXERCISES)}</p>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {notices}
        {aiControls && <div className="px-4 pb-4">{aiControls}</div>}
        {replacingIndex !== null && (
          <div className="text-ink flex items-center justify-between gap-3 border-t-2 border-white bg-white px-4 py-1.5">
            <p className="type-name min-w-0 text-base" role="status">
              {replacingExerciseName === null ? text.replacingUnnamed : text.replacing(replacingExerciseName)}
            </p>
            <button
              type="button"
              disabled={pending}
              onClick={onCancelReplace}
              className="press focus-visible:outline-ink inline-flex min-h-11 shrink-0 items-center gap-1 rounded-sm text-sm font-bold underline decoration-2 underline-offset-4 focus-visible:outline-2 disabled:opacity-45"
            >
              <X aria-hidden="true" className="size-4" /> {text.cancelReplace}
            </button>
          </div>
        )}
        {draft.length === 0 ? (
          <div className="border-y-2 border-white px-4 py-8">
            <p className="type-name text-2xl">{text.empty}</p>
            <p className="mt-1 text-sm font-medium">{boardText.dock.hint}</p>
          </div>
        ) : (
          <ol ref={listRef} className="border-b-2 border-white" aria-label={text.listLabel}>
            {draft.map((item, index) => {
              const exercise = exercisesById.get(item.exerciseId);
              const valid =
                Number.isSafeInteger(item.sets) &&
                item.sets >= MIN_SETS &&
                item.sets <= MAX_SETS &&
                Number.isSafeInteger(item.reps) &&
                item.reps >= MIN_REPS &&
                item.reps <= MAX_REPS;
              const exerciseName = exercise?.name ?? text.unknownExercise;
              const marked = rerollSelection?.selectedIds.has(item.exerciseId) ?? false;
              return (
                <li
                  key={item.exerciseId}
                  data-lane={item.exerciseId}
                  data-landing={item.exerciseId}
                  data-number={index + 1}
                  className={cn(
                    "lane flex gap-2 pt-2 pr-1 pb-2.5 pl-4",
                    (marked || replacingIndex === index) && "bg-track-deep",
                  )}
                >
                  <span aria-hidden="true" className="type-numeral w-[1.3em] shrink-0 pt-1.5 text-[2rem]">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="type-name pt-2 text-lg">
                          <span className="sr-only">{index + 1}. </span>
                          {exerciseName}
                        </h3>
                        {rerollSelection && (
                          <label
                            className={cn(
                              "inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold select-none",
                              pending && "cursor-not-allowed opacity-45",
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={marked}
                              disabled={pending}
                              aria-label={text.replaceWithAiFor(exerciseName)}
                              onChange={() => {
                                rerollSelection.onToggle(item.exerciseId);
                              }}
                              className="accent-ink size-5 cursor-pointer disabled:cursor-not-allowed"
                            />
                            {text.replaceWithAi}
                          </label>
                        )}
                      </div>
                      {onReorderItem && (
                        <button
                          type="button"
                          disabled={pending || draft.length < 2}
                          aria-label={boardText.actions.reorder(exerciseName)}
                          className={cn(iconButton, "cursor-grab touch-none")}
                          {...getHandleProps(index)}
                        >
                          <GripVertical aria-hidden="true" className="size-5" />
                        </button>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-end gap-1.5">
                      <label className="w-14 text-xs leading-4 font-semibold whitespace-nowrap">
                        {text.sets}
                        <input
                          type="number"
                          inputMode="numeric"
                          min={MIN_SETS}
                          max={MAX_SETS}
                          value={Number.isNaN(item.sets) ? "" : item.sets}
                          disabled={pending}
                          aria-invalid={!valid || undefined}
                          onChange={(event) => {
                            onUpdateItem(index, { sets: event.target.valueAsNumber });
                          }}
                          className={cn("block", numberInput)}
                        />
                      </label>
                      <label className="w-14 text-xs leading-4 font-semibold whitespace-nowrap">
                        {text.reps}
                        <input
                          type="number"
                          inputMode="numeric"
                          min={MIN_REPS}
                          max={MAX_REPS}
                          value={Number.isNaN(item.reps) ? "" : item.reps}
                          disabled={pending}
                          aria-invalid={!valid || undefined}
                          onChange={(event) => {
                            onUpdateItem(index, { reps: event.target.valueAsNumber });
                          }}
                          className={cn("block", numberInput)}
                        />
                      </label>
                      <div className="ml-auto flex">
                        <button
                          type="button"
                          disabled={index === 0 || pending}
                          onClick={() => {
                            capture();
                            onMoveItem(index, "up");
                          }}
                          className={cn(iconButton, "w-9 sm:w-11")}
                          aria-label={exercise ? text.moveExerciseUp(exercise.name) : text.moveUnknownUp}
                          title={text.moveUp}
                        >
                          <ArrowUp aria-hidden="true" className="size-5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === draft.length - 1 || pending}
                          onClick={() => {
                            capture();
                            onMoveItem(index, "down");
                          }}
                          className={cn(iconButton, "w-9 sm:w-11")}
                          aria-label={exercise ? text.moveExerciseDown(exercise.name) : text.moveUnknownDown}
                          title={text.moveDown}
                        >
                          <ArrowDown aria-hidden="true" className="size-5" />
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => {
                            onToggleReplace(index);
                          }}
                          className={cn(iconButton, replacingIndex === index && "text-ink bg-white hover:bg-white")}
                          aria-label={exercise ? text.replaceExercise(exercise.name) : text.replaceUnknown}
                          aria-pressed={replacingIndex === index}
                          title={replacingIndex === index ? text.cancelReplacement : text.replace}
                        >
                          <Replace aria-hidden="true" className="size-5" />
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => {
                            capture();
                            onRemoveItem(index, item.exerciseId);
                          }}
                          className={iconButton}
                          aria-label={exercise ? text.removeExercise(exercise.name) : text.removeUnknown}
                          title={text.remove}
                        >
                          <Trash2 aria-hidden="true" className="size-5" />
                        </button>
                      </div>
                    </div>
                    {!valid && (
                      <p className="bg-ink mt-2 mr-3 px-2 py-1.5 text-sm leading-snug font-medium">
                        {text.invalidPrescription(MAX_SETS, MAX_REPS)}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      <div className="flex shrink-0 flex-row-reverse gap-2 border-t-2 border-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={!draftValid || pending}
          onClick={onSave}
          className="press type-name text-ink inline-flex min-h-14 flex-[1.8] items-center justify-center rounded-sm bg-white px-3 text-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? saving : saveLabel}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          className="press type-name inline-flex min-h-14 flex-1 items-center justify-center rounded-sm border-2 border-white px-3 text-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          {commonMessages[locale].cancel}
        </button>
      </div>
    </section>
  );
}
