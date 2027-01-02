import { ArrowDown, ArrowUp, Plus, Replace, Trash2, X } from "lucide-react";
import { useLocale } from "@/components/i18n";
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
  onCancelReplace: () => void;
  onToggleReplace: (index: number) => void;
  onUpdateItem: (index: number, update: Partial<ManualWorkoutDraftItem>) => void;
  onMoveItem: (index: number, direction: "up" | "down") => void;
  onRemoveItem: (index: number, exerciseId: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

export default function WorkoutDraftPanel({
  draft,
  exercisesById,
  replacingIndex,
  replacingExerciseName,
  pending,
  draftValid,
  saveLabel,
  rerollSelection,
  onCancelReplace,
  onToggleReplace,
  onUpdateItem,
  onMoveItem,
  onRemoveItem,
  onSave,
  onCancel,
}: Props) {
  const locale = useLocale();
  const text = workoutsMessages[locale].draft;
  const saving = workoutsMessages[locale].saving;

  return (
    <section className="min-w-0 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl sm:p-6">
      <h2 className="text-2xl font-bold text-white">{text.heading}</h2>
      {replacingIndex !== null && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-300/30 bg-amber-400/10 p-3 sm:flex-row sm:items-center sm:justify-between xl:flex-col xl:items-stretch">
          <p className="text-sm text-amber-100" role="status">
            {replacingExerciseName === null ? text.replacingUnnamed : text.replacing(replacingExerciseName)}
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={onCancelReplace}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-amber-100/25 px-3 py-2 text-sm font-medium text-amber-50 disabled:opacity-45"
          >
            <X aria-hidden="true" className="size-4" /> {text.cancelReplace}
          </button>
        </div>
      )}
      <p className="mt-2 text-sm text-blue-100/60">{text.selected(draft.length, MAX_WORKOUT_EXERCISES)}</p>
      {draft.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-white/15 px-4 py-8 text-center">
          <Plus aria-hidden="true" className="mx-auto size-8 text-white/30" />
          <p className="mt-3 font-semibold text-white">{text.empty}</p>
        </div>
      ) : (
        <ol className="mt-5 space-y-3" aria-label={text.listLabel}>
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
                className={cn(
                  "rounded-xl border border-white/10 bg-black/15 p-4",
                  marked && "border-purple-300/50 bg-purple-500/10",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <h3 className="min-w-0 font-semibold break-words text-white">
                    {index + 1}. {exerciseName}
                  </h3>
                  {rerollSelection && (
                    <label
                      className={cn(
                        "-my-2 inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 text-sm font-medium text-purple-100",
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
                        className="size-5 cursor-pointer accent-purple-500 disabled:cursor-not-allowed"
                      />
                      {text.replaceWithAi}
                    </label>
                  )}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <label className="text-sm font-medium text-blue-50">
                    {text.sets}
                    <input
                      type="number"
                      min={MIN_SETS}
                      max={MAX_SETS}
                      value={Number.isNaN(item.sets) ? "" : item.sets}
                      disabled={pending}
                      aria-invalid={!valid || undefined}
                      onChange={(event) => {
                        onUpdateItem(index, { sets: event.target.valueAsNumber });
                      }}
                      className="mt-2 min-h-11 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-white"
                    />
                  </label>
                  <label className="text-sm font-medium text-blue-50">
                    {text.reps}
                    <input
                      type="number"
                      min={MIN_REPS}
                      max={MAX_REPS}
                      value={Number.isNaN(item.reps) ? "" : item.reps}
                      disabled={pending}
                      aria-invalid={!valid || undefined}
                      onChange={(event) => {
                        onUpdateItem(index, { reps: event.target.valueAsNumber });
                      }}
                      className="mt-2 min-h-11 w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-white"
                    />
                  </label>
                </div>
                {!valid && <p className="mt-2 text-xs text-red-200">{text.invalidPrescription(MAX_SETS, MAX_REPS)}</p>}
                <div className="mt-4 flex w-full items-center justify-between gap-4">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={index === 0 || pending}
                      onClick={() => {
                        onMoveItem(index, "up");
                      }}
                      className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white disabled:cursor-not-allowed disabled:opacity-35"
                      aria-label={exercise ? text.moveExerciseUp(exercise.name) : text.moveUnknownUp}
                      title={text.moveUp}
                    >
                      <ArrowUp aria-hidden="true" className="size-4" />
                    </button>
                    <button
                      type="button"
                      disabled={index === draft.length - 1 || pending}
                      onClick={() => {
                        onMoveItem(index, "down");
                      }}
                      className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white disabled:cursor-not-allowed disabled:opacity-35"
                      aria-label={exercise ? text.moveExerciseDown(exercise.name) : text.moveUnknownDown}
                      title={text.moveDown}
                    >
                      <ArrowDown aria-hidden="true" className="size-4" />
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        onToggleReplace(index);
                      }}
                      className={cn(
                        "inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white disabled:cursor-not-allowed disabled:opacity-35",
                        replacingIndex === index && "bg-white/10",
                      )}
                      aria-label={exercise ? text.replaceExercise(exercise.name) : text.replaceUnknown}
                      aria-pressed={replacingIndex === index}
                      title={replacingIndex === index ? text.cancelReplacement : text.replace}
                    >
                      <Replace aria-hidden="true" className="size-4" />
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        onRemoveItem(index, item.exerciseId);
                      }}
                      className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white disabled:cursor-not-allowed disabled:opacity-35"
                      aria-label={exercise ? text.removeExercise(exercise.name) : text.removeUnknown}
                      title={text.remove}
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div className="mt-6 flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row-reverse">
        <button
          type="button"
          disabled={!draftValid || pending}
          onClick={onSave}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          {pending ? saving : saveLabel}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-white/15 px-4 py-2.5 text-sm font-semibold text-blue-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {commonMessages[locale].cancel}
        </button>
      </div>
    </section>
  );
}
