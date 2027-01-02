import { useEffect, useRef } from "react";
import { useLocale } from "@/components/i18n";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";

interface Props {
  confirmation: { count: 3 | 4; token: string } | null;
  pending: boolean;
  variant?: "full" | "partial";
  onCancel: () => void;
  onConfirm: (token: string) => void;
}

export default function ReducedWorkoutConfirmationDialog({
  confirmation,
  pending,
  variant = "full",
  onCancel,
  onConfirm,
}: Props) {
  const messages = workoutsMessages[useLocale()];
  const text = messages.reducedDialog;
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirmation && !dialog.open) dialog.showModal();
    if (!confirmation && dialog.open) dialog.close();
  }, [confirmation]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="reduced-confirmation-title"
      className="border-border bg-popover text-foreground backdrop:bg-scrim m-auto w-[calc(100%-2rem)] max-w-[30rem] rounded-2xl border p-0"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
    >
      <div className="space-y-4 p-6">
        <h2 id="reduced-confirmation-title" className="text-lg font-semibold">
          {text.title}
        </h2>
        <p className="text-muted-foreground text-sm leading-6">
          {(variant === "partial" ? text.partial : text.full)(confirmation?.count ?? 0)}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={pending}
            onClick={onCancel}
            className="border-border min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-45"
          >
            {text.keepPlanning}
          </button>
          <button
            type="button"
            disabled={pending || !confirmation}
            onClick={() => {
              if (confirmation) onConfirm(confirmation.token);
            }}
            className="bg-primary min-h-11 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-45"
          >
            {pending ? messages.ai.generating : text.generate}
          </button>
        </div>
      </div>
    </dialog>
  );
}
