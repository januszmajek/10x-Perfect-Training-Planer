import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { useLocale } from "@/components/i18n";
import { useSheetDrag } from "@/components/hooks/useSheetDrag";
import { Prescription } from "@/components/workouts/BoardLane";
import { boardMessages } from "@/lib/i18n/messages/board";
import { cn } from "@/lib/utils";
import type { Lane } from "@/lib/workout-session";

interface Props {
  open: boolean;
  lanes: readonly Lane[];
  names: ReadonlyMap<string, string>;
  includedIds: ReadonlySet<string>;
  saving: boolean;
  /** The workout started, so there is progress to clear. */
  started: boolean;
  error: ReactNode;
  onToggle: (exerciseId: string) => void;
  onRecord: () => void;
  onClear: () => void;
  onClose: () => void;
}

/** Shows what goes into history before anything goes there. */
export default function FinishSheet({
  open,
  lanes,
  names,
  includedIds,
  saving,
  started,
  error,
  onToggle,
  onRecord,
  onClear,
  onClose,
}: Props) {
  const text = boardMessages[useLocale()];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const count = includedIds.size;
  // The list stays after the first use, so that it does not vanish while the sheet slides away.
  const [used, setUsed] = useState(open);
  if (open && !used) setUsed(true);
  const headerProps = useSheetDrag(dialogRef, onClose, !saving);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  if (!used) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="finish-title"
      aria-describedby="finish-help"
      onCancel={(event) => {
        if (saving) event.preventDefault();
      }}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
      className="sheet-dialog text-ink backdrop:bg-ink/70 mx-0 mt-auto mb-0 max-h-[calc(100dvh-1.5rem)] w-full max-w-none overflow-hidden bg-white p-0 sm:mx-auto sm:max-w-xl"
    >
      <div className="flex max-h-[calc(100dvh-1.5rem)] flex-col">
        <div {...headerProps} className="shrink-0 touch-none px-4 pt-5 pb-3 sm:px-6">
          <h2 id="finish-title" className="type-name text-3xl sm:text-4xl">
            {text.finishSheet.title(count)}
          </h2>
          <p id="finish-help" className="text-ink/75 mt-1.5 text-sm leading-snug font-medium">
            {count === 0 ? text.finishSheet.helpNothing : text.finishSheet.help}
          </p>
        </div>
        <ul
          aria-label={text.finishSheet.listLabel}
          className="border-ink min-h-0 flex-1 overflow-y-auto overscroll-contain border-y-2"
        >
          {lanes.map((lane) => {
            const name = names.get(lane.exerciseId) ?? "";
            const included = includedIds.has(lane.exerciseId);
            return (
              <li key={lane.exerciseId} className="border-ink/20 border-t first:border-t-0">
                <label
                  className={cn(
                    "press-row has-focus-visible:outline-ink flex min-h-12 cursor-pointer items-center gap-3 px-4 py-1.5 has-focus-visible:outline-2 has-focus-visible:-outline-offset-4 sm:px-6",
                    !included && "bg-sheet",
                  )}
                >
                  <input
                    type="checkbox"
                    className="peer sr-only"
                    checked={included}
                    disabled={saving}
                    onChange={() => {
                      onToggle(lane.exerciseId);
                    }}
                  />
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-sm border-2",
                      included ? "border-track bg-track text-white" : "border-ink/50",
                    )}
                  >
                    {included && <Check className="size-5" strokeWidth={4} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("type-name line-clamp-2 text-lg", !included && "text-ink/75 line-through")}>
                      {name}
                    </span>
                    {started && lane.status !== "done" && (
                      <span className="text-ink/75 mt-0.5 block text-sm leading-none font-semibold">
                        {" "}
                        {text.states[lane.status]}
                      </span>
                    )}
                  </span>
                  <Prescription
                    sets={lane.sets}
                    reps={lane.reps}
                    className={cn("text-lg", !included && "opacity-70")}
                  />
                </label>
              </li>
            );
          })}
        </ul>
        <div className="shrink-0 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          {error}
          <button
            type="button"
            disabled={saving || count === 0}
            onClick={onRecord}
            className="press type-name bg-ink focus-visible:outline-ink flex min-h-14 w-full items-center justify-center gap-2 rounded-sm px-4 text-xl text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-45"
          >
            {saving && <LoaderCircle aria-hidden="true" className="size-5 animate-spin" />}
            {saving ? text.finishSheet.saving : text.finishSheet.record(count)}
          </button>
          <div className="mt-1 flex justify-between gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="press focus-visible:outline-ink min-h-11 rounded-sm font-bold underline decoration-2 underline-offset-4 focus-visible:outline-2 disabled:opacity-45"
            >
              {text.finishSheet.back}
            </button>
            {started && (
              <button
                type="button"
                disabled={saving}
                onClick={onClear}
                className="press text-track-deep focus-visible:outline-ink min-h-11 rounded-sm font-bold underline decoration-2 underline-offset-4 focus-visible:outline-2 disabled:opacity-45"
              >
                {count === 0 ? text.finishSheet.keepPlan : text.finishSheet.clear}
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
