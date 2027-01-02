import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, RefreshCw, Replace, Trash2 } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { planMessages } from "@/lib/i18n/messages/plan";
import { commonMessages } from "@/lib/i18n/messages/common";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import { cn } from "@/lib/utils";
import {
  MAX_REPS,
  MAX_SETS,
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
  pending: boolean;
  draftValid: boolean;
  saveLabel: string;
  rerollSelection?: RerollSelectionControls;
  /** Shown in place of the plan while it is empty. */
  start?: ReactNode;
  /** Shown under the plan. */
  tools?: ReactNode;
  error: string | null;
  onOpenCatalogue: () => void;
  onReplace: (index: number) => void;
  onUpdateItem: (index: number, update: Partial<ManualWorkoutDraftItem>) => void;
  onMoveItem: (index: number, direction: "up" | "down") => void;
  onRemoveItem: (index: number, exerciseId: string) => void;
  onSave: () => void;
  onSaveAndStart?: () => void;
  onCancel: () => void;
}

export default function WorkoutDraftPanel({
  draft,
  exercisesById,
  pending,
  draftValid,
  saveLabel,
  rerollSelection,
  start,
  tools,
  error,
  onOpenCatalogue,
  onReplace,
  onUpdateItem,
  onMoveItem,
  onRemoveItem,
  onSave,
  onSaveAndStart,
  onCancel,
}: Props) {
  const locale = useLocale();
  const text = workoutsMessages[locale].draft;
  const saving = workoutsMessages[locale].saving;

  const [openId, setOpenId] = useState<string | null>(null);
  const action =
    "press inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-foreground disabled:cursor-not-allowed disabled:opacity-35";

  return (
    <section className="min-w-0">
      <h2 className="sr-only">{text.heading}</h2>
      {draft.length === 0 ? (
        (start ?? <p className="text-muted-foreground py-6 text-lg">{text.empty}</p>)
      ) : (
        <ol aria-label={text.listLabel}>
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
            // A wrong number must stay in sight until it is corrected.
            const open = !valid || openId === item.exerciseId;
            return (
              <li key={item.exerciseId} className="border-border border-b">
                <div className="flex items-center gap-1">
                  <div className="press relative min-h-16 min-w-0 flex-1 py-2.5">
                    <h3>
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => {
                          setOpenId(open ? null : item.exerciseId);
                        }}
                        className={cn(
                          "block w-full text-left text-lg leading-snug font-medium wrap-break-word after:absolute after:inset-0 after:rounded-lg",
                          marked && "text-muted-foreground",
                        )}
                      >
                        {exerciseName}
                      </button>
                    </h3>
                    <p className="text-muted-foreground text-sm tabular-nums">
                      {valid ? planMessages[locale].prescription(item.sets, item.reps) : "–"}
                    </p>
                  </div>
                  {rerollSelection && (
                    <label
                      title={text.replaceWithAi}
                      className={cn(
                        "press relative inline-flex size-11 shrink-0 cursor-pointer items-center justify-center",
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
                        className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                      />
                      <span
                        aria-hidden="true"
                        className="text-muted-foreground peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:outline-ring inline-flex size-9 items-center justify-center rounded-full peer-focus-visible:outline-2"
                      >
                        <RefreshCw className="size-4" />
                      </span>
                    </label>
                  )}
                </div>
                {open && (
                  <div className="pb-3">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-muted-foreground text-sm">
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
                            // The row stays open when the number becomes right again.
                            setOpenId(item.exerciseId);
                            onUpdateItem(index, { sets: event.target.valueAsNumber });
                          }}
                          className="bg-secondary text-foreground mt-1 min-h-12 w-full rounded-xl px-4 text-lg font-medium tabular-nums"
                        />
                      </label>
                      <label className="text-muted-foreground text-sm">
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
                            setOpenId(item.exerciseId);
                            onUpdateItem(index, { reps: event.target.valueAsNumber });
                          }}
                          className="bg-secondary text-foreground mt-1 min-h-12 w-full rounded-xl px-4 text-lg font-medium tabular-nums"
                        />
                      </label>
                    </div>
                    {!valid && (
                      <p className="text-destructive mt-2 text-sm">{text.invalidPrescription(MAX_SETS, MAX_REPS)}</p>
                    )}
                    <div className="mt-2 -ml-2 flex items-center justify-between">
                      <div className="flex">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => {
                            onReplace(index);
                          }}
                          aria-label={exercise ? text.replaceExercise(exercise.name) : text.replaceUnknown}
                          className={action}
                        >
                          <Replace aria-hidden="true" className="size-4" /> {text.replace}
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => {
                            onRemoveItem(index, item.exerciseId);
                          }}
                          aria-label={exercise ? text.removeExercise(exercise.name) : text.removeUnknown}
                          className={action}
                        >
                          <Trash2 aria-hidden="true" className="size-4" /> {text.remove}
                        </button>
                      </div>
                      <div className="flex">
                        <button
                          type="button"
                          disabled={index === 0 || pending}
                          onClick={() => {
                            onMoveItem(index, "up");
                          }}
                          className={cn(action, "w-11 justify-center")}
                          aria-label={exercise ? text.moveExerciseUp(exercise.name) : text.moveUnknownUp}
                          title={text.moveUp}
                        >
                          <ArrowUp aria-hidden="true" className="size-5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === draft.length - 1 || pending}
                          onClick={() => {
                            onMoveItem(index, "down");
                          }}
                          className={cn(action, "w-11 justify-center")}
                          aria-label={exercise ? text.moveExerciseDown(exercise.name) : text.moveUnknownDown}
                          title={text.moveDown}
                        >
                          <ArrowDown aria-hidden="true" className="size-5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {(draft.length > 0 || !start) && (
        <button
          type="button"
          disabled={pending}
          onClick={onOpenCatalogue}
          className="press text-primary inline-flex min-h-14 w-full items-center gap-2 rounded-lg text-lg font-medium disabled:opacity-45"
        >
          <Plus aria-hidden="true" className="size-5" /> {text.addExercise}
        </button>
      )}
      {tools}
      <button
        type="button"
        disabled={pending}
        onClick={onCancel}
        className="press text-muted-foreground min-h-11 rounded-lg text-sm font-medium disabled:opacity-45"
      >
        {commonMessages[locale].cancel}
      </button>
      <div className="bg-background sticky bottom-0 z-10 -mx-4 mt-4 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {error && (
          <p role="alert" className="text-destructive mb-3 text-sm leading-snug">
            {error}
          </p>
        )}
        {draft.length > 0 && (
          <div className="flex gap-3">
            <button
              type="button"
              disabled={!draftValid || pending}
              onClick={onSave}
              className={cn(
                "press min-h-14 flex-1 rounded-2xl px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-45",
                onSaveAndStart ? "bg-secondary text-secondary-foreground" : "bg-primary text-primary-foreground",
              )}
            >
              {pending ? saving : saveLabel}
            </button>
            {onSaveAndStart && (
              <button
                type="button"
                disabled={!draftValid || pending}
                onClick={onSaveAndStart}
                className="press bg-primary text-primary-foreground min-h-14 flex-[1.4] rounded-2xl px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-45"
              >
                {text.start}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
