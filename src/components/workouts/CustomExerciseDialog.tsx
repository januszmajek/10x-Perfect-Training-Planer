import { useEffect, useRef, useState, type RefObject, type SyntheticEvent } from "react";
import {
  CUSTOM_EXERCISE_API_PATH,
  CUSTOM_EXERCISE_REQUEST_VERSION,
  MAX_CUSTOM_EXERCISE_NAME_LENGTH,
  normalizeCustomExerciseName,
  parseCustomExerciseResponse,
  type CustomExerciseErrorCode,
  type CustomExerciseRequest,
} from "@/lib/custom-exercises";
import type { CatalogueExercise, EquipmentType } from "@/lib/manual-workout-builder";
import { cn } from "@/lib/utils";
import { HISTORY_EQUIPMENT_OPTIONS } from "@/lib/workout-history-client";

interface Props {
  initialName: string;
  muscles: [string, string][];
  /** Returns the same exercise ID for the same values, also after the dialog closed and opened again. */
  getAttemptId: (values: string) => string;
  /** Exercise IDs whose save had no clear answer, with their lower-case names. The database can already have them. */
  unansweredAttemptsRef: RefObject<Map<string, string>>;
  onCreated: (exercise: CatalogueExercise) => void;
  onClose: () => void;
}

interface Failure {
  message: string;
  requestId: string | null;
}

const RETRY_MESSAGE = "The exercise could not be saved. Your values are still here; try again.";

const MAYBE_SAVED_MESSAGE =
  "Your earlier attempt with this name was possibly saved. Enter the earlier values again, or choose a different name.";

/** Without a limit, a request that never ends would lock the dialog and the unsaved workout behind it. */
const CREATE_TIMEOUT_MS = 15_000;

const ERROR_MESSAGES: Record<CustomExerciseErrorCode, string> = {
  validation_failed: "The exercise could not be validated. Check the name and the muscle groups, then try again.",
  confirmation_required: RETRY_MESSAGE,
  stale_plan: RETRY_MESSAGE,
  unauthenticated: "Your session is no longer available. Sign in again before creating an exercise.",
  origin_rejected: "The request was rejected by the security check. Reload this page before trying again.",
  persistence_failed: RETRY_MESSAGE,
  name_taken: "An exercise with this name already exists. Choose a different name.",
};

const FIELD_CLASS = "mt-2 min-h-11 w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-white";

function formatLabel(value: string): string {
  return value
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function readFailure(value: unknown): Failure {
  if (typeof value !== "object" || value === null) return { message: RETRY_MESSAGE, requestId: null };
  const { code, requestId } = value as { code?: unknown; requestId?: unknown };
  return {
    message:
      typeof code === "string" && Object.hasOwn(ERROR_MESSAGES, code)
        ? ERROR_MESSAGES[code as CustomExerciseErrorCode]
        : RETRY_MESSAGE,
    requestId: typeof requestId === "string" ? requestId : null,
  };
}

function MuscleGroupField({
  legend,
  muscles,
  selected,
  unavailable,
  onToggle,
}: {
  legend: string;
  muscles: [string, string][];
  selected: string[];
  unavailable?: string[];
  onToggle: (code: string) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-white">{legend}</legend>
      <div className="mt-1 grid grid-cols-2 gap-x-3 sm:grid-cols-3">
        {muscles.map(([code, name]) => {
          const disabled = unavailable?.includes(code) ?? false;
          return (
            <label
              key={code}
              className={cn(
                "flex min-h-11 cursor-pointer items-center gap-2 text-sm text-blue-100/85",
                disabled && "cursor-not-allowed opacity-45",
              )}
            >
              <input
                type="checkbox"
                checked={selected.includes(code)}
                disabled={disabled}
                onChange={() => {
                  onToggle(code);
                }}
                className="size-5 shrink-0 accent-purple-500"
              />
              {name}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function toggle(codes: string[], code: string): string[] {
  return codes.includes(code) ? codes.filter((item) => item !== code) : [...codes, code];
}

export default function CustomExerciseDialog({
  initialName,
  muscles,
  getAttemptId,
  unansweredAttemptsRef,
  onCreated,
  onClose,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const savingRef = useRef(false);
  const submitFocusRef = useRef<HTMLElement | null>(null);
  const [name, setName] = useState(initialName);
  const [equipment, setEquipment] = useState<EquipmentType | "">("");
  const [primary, setPrimary] = useState<string[]>([]);
  const [secondary, setSecondary] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // The disabled fields lose the focus while the save runs. A keyboard user gets it back after a failure.
  useEffect(() => {
    if (saving) return;
    submitFocusRef.current?.focus();
    submitFocusRef.current = null;
  }, [saving]);

  function setSavingState(next: boolean) {
    savingRef.current = next;
    setSaving(next);
  }

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (savingRef.current) return;

    const normalizedName = normalizeCustomExerciseName(name);
    const problem =
      normalizedName === null
        ? `Enter a name of 1 to ${MAX_CUSTOM_EXERCISE_NAME_LENGTH} characters without hidden characters.`
        : equipment === ""
          ? "Choose the equipment."
          : primary.length === 0
            ? "Choose at least one primary muscle group."
            : null;
    if (problem !== null || normalizedName === null || equipment === "") {
      setFailure({ message: problem ?? RETRY_MESSAGE, requestId: null });
      return;
    }

    const values = {
      name: normalizedName,
      equipment,
      primaryMuscles: [...primary].sort(),
      secondaryMuscles: [...secondary].sort(),
    };
    // The same values keep their ID, so a retry after a lost answer finds the stored exercise. Changed values need a
    // new ID, because the database answers with the stored exercise for the same ID and name.
    const exerciseId = getAttemptId(JSON.stringify(values));
    const request: CustomExerciseRequest = { version: CUSTOM_EXERCISE_REQUEST_VERSION, exerciseId, ...values };

    submitFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const nameKey = normalizedName.toLowerCase();
    setSavingState(true);
    setFailure(null);
    try {
      const response = await fetch(CUSTOM_EXERCISE_API_PATH, {
        method: "POST",
        credentials: "same-origin",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(CREATE_TIMEOUT_MS),
      });
      const body: unknown = await response.json();
      const exercise = response.ok ? parseCustomExerciseResponse(body, exerciseId) : null;
      if (exercise) {
        savingRef.current = false;
        onCreated(exercise);
        return;
      }
      const next = readFailure(body);
      if (response.ok || response.status >= 500) unansweredAttemptsRef.current.set(exerciseId, nameKey);
      // A stored exercise answers its own ID with success, so this attempt was not saved.
      if (response.status === 409) unansweredAttemptsRef.current.delete(exerciseId);
      setFailure(
        response.status === 409 && [...unansweredAttemptsRef.current.values()].includes(nameKey)
          ? { ...next, message: MAYBE_SAVED_MESSAGE }
          : next,
      );
    } catch {
      unansweredAttemptsRef.current.set(exerciseId, nameKey);
      setFailure({ message: RETRY_MESSAGE, requestId: null });
    }
    setSavingState(false);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="custom-exercise-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] max-w-[36rem] scroll-pb-48 overflow-y-auto overscroll-contain rounded-2xl border border-white/15 bg-slate-950 p-0 text-white shadow-2xl backdrop:bg-black/70"
      onKeyDown={(event) => {
        if (event.key === "Escape" && savingRef.current) event.preventDefault();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!savingRef.current) onClose();
      }}
      onClose={(event) => {
        // A browser can close a dialog without a cancel event that the page can stop.
        if (savingRef.current) event.currentTarget.showModal();
        else onClose();
      }}
    >
      <form className="space-y-5 p-5 sm:p-6" noValidate onSubmit={(event) => void submit(event)}>
        <h2 id="custom-exercise-title" className="text-xl font-bold">
          Create exercise
        </h2>
        <fieldset disabled={saving} className="min-w-0 space-y-5">
          <label className="block text-sm font-semibold text-white">
            Exercise name
            <input
              type="text"
              value={name}
              autoComplete="off"
              onChange={(event) => {
                setName(event.target.value);
              }}
              className={FIELD_CLASS}
            />
          </label>
          <label className="block text-sm font-semibold text-white">
            Equipment
            <select
              value={equipment}
              onChange={(event) => {
                setEquipment(HISTORY_EQUIPMENT_OPTIONS.find((option) => option === event.target.value) ?? "");
              }}
              className={FIELD_CLASS}
            >
              <option value="">Choose equipment</option>
              {HISTORY_EQUIPMENT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {formatLabel(option)}
                </option>
              ))}
            </select>
          </label>
          <MuscleGroupField
            legend="Primary muscles"
            muscles={muscles}
            selected={primary}
            onToggle={(code) => {
              setPrimary((current) => toggle(current, code));
              setSecondary((current) => current.filter((item) => item !== code));
            }}
          />
          <MuscleGroupField
            legend="Secondary muscles (optional)"
            muscles={muscles}
            selected={secondary}
            unavailable={primary}
            onToggle={(code) => {
              setSecondary((current) => toggle(current, code));
            }}
          />
        </fieldset>
        {/* Stays in view at the end of a long form, but not on a short screen, where it would cover the fields. */}
        <div className="sticky bottom-0 -mx-5 -mb-5 space-y-3 border-t border-white/10 bg-slate-950 p-5 sm:-mx-6 sm:-mb-6 sm:px-6 [@media(max-height:32rem)]:static">
          {failure && (
            <div
              role="alert"
              className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-100"
            >
              <p>{failure.message}</p>
              {failure.requestId && (
                <p className="mt-1 text-xs text-red-100/70">Support request ID: {failure.requestId}</p>
              )}
            </div>
          )}
          <div className="flex flex-row-reverse gap-3">
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 flex-1 rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold disabled:opacity-45 sm:flex-none"
            >
              {saving ? "Saving…" : "Save exercise"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-11 flex-1 rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold disabled:opacity-45 sm:flex-none"
            >
              Cancel
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
