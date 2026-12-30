import { useEffect, useRef, useState } from "react";
import {
  CUSTOM_EXERCISE_API_PATH,
  CUSTOM_EXERCISE_DELETE_REQUEST_VERSION,
  parseCustomExerciseDeleteResponse,
  type CustomExerciseDeleteRequest,
  type CustomExerciseErrorCode,
} from "@/lib/custom-exercises";
import type { CatalogueExercise } from "@/lib/manual-workout-builder";

interface Props {
  exercise: CatalogueExercise;
  /** What the delete does to the unsaved draft. */
  draftEffect: "kept" | "removed" | "none";
  onDeleted: () => void;
  onClose: () => void;
}

interface Failure {
  message: string;
  requestId: string | null;
}

const RETRY_MESSAGE = "The exercise could not be deleted. Try again.";

/** Without a limit, a request that never ends would lock the dialog and the unsaved workout behind it. */
const DELETE_TIMEOUT_MS = 15_000;

const ERROR_MESSAGES: Partial<Record<CustomExerciseErrorCode, string>> = {
  unauthenticated: "Your session is no longer available. Sign in again before deleting an exercise.",
  origin_rejected: "The request was rejected by the security check. Reload this page before trying again.",
};

const DRAFT_MESSAGES: Record<Props["draftEffect"], string | null> = {
  kept: "It stays in this workout, because your saved plan contains it. If you remove it, you cannot add it again.",
  removed: "It also goes out of your unsaved workout.",
  none: null,
};

export default function CustomExerciseDeleteDialog({ exercise, draftEffect, onDeleted, onClose }: Props) {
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
    let next: Failure = { message: RETRY_MESSAGE, requestId: null };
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
        message: (code && ERROR_MESSAGES[code]) ?? RETRY_MESSAGE,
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
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-slate-950 p-5 text-white shadow-2xl backdrop:bg-slate-950/80"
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
        Delete “{exercise.name}”?
      </h2>
      <div id="delete-exercise-description" className="mt-3 space-y-2 text-sm leading-6 text-blue-100/70">
        <p>You cannot add it to a workout again. Saved workouts and history keep it.</p>
        {DRAFT_MESSAGES[draftEffect] && <p>{DRAFT_MESSAGES[draftEffect]}</p>}
      </div>
      {failure && (
        <div role="alert" className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm">
          <p className="text-red-100">{failure.message}</p>
          {failure.requestId && <p className="mt-1 text-xs text-red-100/70">Support request ID: {failure.requestId}</p>}
        </div>
      )}
      {/* Cancel comes first, so the dialog opens with the focus on the safe choice. */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
        <button
          type="button"
          disabled={deleting}
          onClick={onClose}
          className="min-h-11 rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold disabled:opacity-45"
        >
          Cancel
        </button>
        <button
          ref={confirmRef}
          type="button"
          disabled={deleting}
          onClick={() => void confirm()}
          className="min-h-11 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-45"
        >
          {deleting ? "Deleting…" : "Delete exercise"}
        </button>
      </div>
    </dialog>
  );
}
