import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/i18n";
import {
  CUSTOM_EXERCISE_API_PATH,
  CUSTOM_EXERCISE_DELETE_REQUEST_VERSION,
  parseCustomExerciseDeleteResponse,
  type CustomExerciseDeleteRequest,
  type CustomExerciseErrorCode,
} from "@/lib/custom-exercises";
import { commonMessages } from "@/lib/i18n/messages/common";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import type { CatalogueExercise } from "@/lib/manual-workout-builder";

interface Props {
  exercise: CatalogueExercise;
  /** What the delete does to the unsaved draft. */
  draftEffect: "kept" | "removed" | "none";
  onDeleted: () => void;
  onClose: () => void;
}

interface Failure {
  key: keyof (typeof workoutsMessages)["en"]["deleteExercise"]["errors"];
  requestId: string | null;
}

/** Without a limit, a request that never ends would lock the dialog and the unsaved workout behind it. */
const DELETE_TIMEOUT_MS = 15_000;

export default function CustomExerciseDeleteDialog({ exercise, draftEffect, onDeleted, onClose }: Props) {
  const locale = useLocale();
  const messages = workoutsMessages[locale];
  const text = messages.deleteExercise;
  const draftMessage = { kept: text.draftKept, removed: text.draftRemoved, none: null }[draftEffect];
  const dialogRef = useRef<HTMLDialogElement>(null);
  const deletingRef = useRef(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // The disabled buttons lose the focus while the request runs. A keyboard user gets it back after a failure.
  useEffect(() => {
    if (failure) confirmRef.current?.focus();
  }, [failure]);

  async function confirm() {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    setFailure(null);
    const request: CustomExerciseDeleteRequest = {
      version: CUSTOM_EXERCISE_DELETE_REQUEST_VERSION,
      exerciseId: exercise.id,
    };
    let next: Failure = { key: "retry", requestId: null };
    try {
      const response = await fetch(CUSTOM_EXERCISE_API_PATH, {
        method: "DELETE",
        credentials: "same-origin",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(DELETE_TIMEOUT_MS),
      });
      const body: unknown = await response.json();
      const { code, requestId } = (body ?? {}) as { code?: CustomExerciseErrorCode; requestId?: unknown };
      // An exercise that does not exist is what the user asked for.
      if (code === "not_found" || (response.ok && parseCustomExerciseDeleteResponse(body, exercise.id))) {
        deletingRef.current = false;
        onDeleted();
        return;
      }
      next = {
        key: code === "unauthenticated" || code === "origin_rejected" ? code : "retry",
        requestId: typeof requestId === "string" ? requestId : null,
      };
    } catch {
      // A repeated delete succeeds, so a lost answer needs no special message.
    }
    deletingRef.current = false;
    setDeleting(false);
    setFailure(next);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="delete-exercise-title"
      aria-describedby="delete-exercise-description"
      className="border-border bg-popover text-foreground backdrop:bg-scrim m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border p-5"
      onKeyDown={(event) => {
        if (event.key === "Escape" && deletingRef.current) event.preventDefault();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!deletingRef.current) onClose();
      }}
      onClose={(event) => {
        // A browser can close a dialog without a cancel event that the page can stop.
        if (deletingRef.current) event.currentTarget.showModal();
        else onClose();
      }}
    >
      <h2 id="delete-exercise-title" className="text-xl font-bold wrap-break-word">
        {text.title(exercise.name)}
      </h2>
      <div id="delete-exercise-description" className="text-muted-foreground mt-3 space-y-2 text-sm leading-6">
        <p>{text.description}</p>
        {draftMessage && <p>{draftMessage}</p>}
      </div>
      {failure && (
        <div role="alert" className="border-destructive/35 bg-destructive/8 mt-4 rounded-xl border px-4 py-3 text-sm">
          <p className="text-destructive">{text.errors[failure.key]}</p>
          {failure.requestId && (
            <p className="text-destructive mt-1 text-xs">
              {messages.supportRequestId} {failure.requestId}
            </p>
          )}
        </div>
      )}
      {/* Cancel comes first, so the dialog opens with the focus on the safe choice. */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={deleting}
          onClick={onClose}
          className="border-border min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-45"
        >
          {commonMessages[locale].cancel}
        </button>
        <button
          ref={confirmRef}
          type="button"
          disabled={deleting}
          onClick={() => void confirm()}
          className="bg-destructive text-destructive-foreground min-h-11 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-45"
        >
          {deleting ? text.deleting : text.confirm}
        </button>
      </div>
    </dialog>
  );
}
