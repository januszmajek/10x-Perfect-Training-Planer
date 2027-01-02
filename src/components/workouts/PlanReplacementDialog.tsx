import { useEffect, useRef } from "react";
import { useLocale } from "@/components/i18n";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";

interface Props {
  plan: CurrentPlannedWorkout | null;
  open: boolean;
  pending: boolean;
  draftValid: boolean;
  onCancel: () => void;
  onConfirm: (plan: CurrentPlannedWorkout) => void;
}

export default function PlanReplacementDialog({ plan, open, pending, draftValid, onCancel, onConfirm }: Props) {
  const messages = workoutsMessages[useLocale()];
  const text = messages.replacementDialog;
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  if (!plan) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="replacement-title"
      aria-describedby="replacement-description"
      onCancel={(event) => {
        if (pending) event.preventDefault();
        else onCancel();
      }}
      onClose={onCancel}
      className="border-caution/35 bg-popover text-foreground backdrop:bg-scrim m-auto w-[calc(100%-2rem)] max-w-2xl rounded-2xl border p-5 sm:p-6"
    >
      <p className="text-caution text-sm font-medium tracking-wide uppercase">{text.eyebrow}</p>
      <h2 id="replacement-title" className="mt-2 text-xl font-bold">
        {text.title}
      </h2>
      <p id="replacement-description" className="text-muted-foreground mt-2 text-sm leading-6">
        {text.description}
      </p>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row-reverse">
        <button
          type="button"
          disabled={pending || !draftValid}
          onClick={() => {
            onConfirm(plan);
          }}
          className="bg-caution text-background min-h-11 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-45"
        >
          {pending ? text.replacing : text.confirm}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          className="border-border text-foreground min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-45"
        >
          {messages.keepEditing}
        </button>
      </div>
    </dialog>
  );
}
