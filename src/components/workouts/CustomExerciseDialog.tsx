import { useEffect, useRef, useState, type RefObject, type SyntheticEvent } from "react";
import {
  CUSTOM_EXERCISE_API_PATH,
  CUSTOM_EXERCISE_REQUEST_VERSION,
  MAX_CUSTOM_EXERCISE_NAME_LENGTH,
  MOVEMENT_PATTERN_OPTIONS,
  needsMovementPattern,
  normalizeCustomExerciseName,
  parseCustomExerciseResponse,
  parseCustomExerciseUpdateResponse,
  type CustomExerciseErrorCode,
  type CustomExerciseMovementPattern,
  type CustomExerciseRequest,
  type CustomExerciseUpdate,
} from "@/lib/custom-exercises";
import type { CatalogueExercise, EquipmentType } from "@/lib/manual-workout-builder";
import { cn } from "@/lib/utils";
import { HISTORY_EQUIPMENT_OPTIONS } from "@/lib/workout-history-client";

interface CreateProps {
  exercise?: undefined;
  initialName: string;
  /** Returns the same exercise ID for the same values, also after the dialog closed and opened again. */
  getAttemptId: (values: string) => string;
  /** Exercise IDs whose save had no clear answer, with their lower-case names. The database can already have them. */
  unansweredAttemptsRef: RefObject<Map<string, string>>;
  onCreated: (exercise: CatalogueExercise) => void;
}

interface EditProps {
  /** The exercise to edit. Without it, the dialog creates a new one. */
  exercise: CatalogueExercise;
  onUpdated: (update: CustomExerciseUpdate) => void;
}

type Props = (CreateProps | EditProps) & {
  muscles: [string, string][];
  onClose: () => void;
};

interface Failure {
  message: string;
  requestId: string | null;
}

const RETRY_MESSAGE = "The exercise could not be saved. Your values are still here; try again.";

const MAYBE_SAVED_MESSAGE =
  "Your earlier attempt with this name was possibly saved. Enter the earlier values again, or choose a different name.";

/** Without a limit, a request that never ends would lock the dialog and the unsaved workout behind it. */
const SAVE_TIMEOUT_MS = 15_000;

const ERROR_MESSAGES: Record<CustomExerciseErrorCode, string> = {
  validation_failed: "The exercise could not be validated. Check the name and the muscle groups, then try again.",
  confirmation_required: RETRY_MESSAGE,
  stale_plan: RETRY_MESSAGE,
  unauthenticated: "Your session is no longer available. Sign in again before saving an exercise.",
  origin_rejected: "The request was rejected by the security check. Reload this page before trying again.",
  persistence_failed: RETRY_MESSAGE,
  name_taken: "An exercise with this name already exists. Choose a different name.",
  not_found: "This exercise no longer exists. Reload the page to update the list.",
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

function MovementField({
  selected,
  firstOptionRef,
  onSelect,
}: {
  firstOptionRef: RefObject<HTMLInputElement | null>;
  selected: CustomExerciseMovementPattern | null;
  onSelect: (value: CustomExerciseMovementPattern) => void;
}) {
  return (
    <fieldset aria-describedby="custom-exercise-movement-help">
      <legend className="text-sm font-semibold text-white">Movement</legend>
      <p id="custom-exercise-movement-help" className="mt-1 text-xs text-blue-100/70">
        Push: bench press. Pull: row. Neither: biceps curl.
      </p>
      <div className="mt-1 grid grid-cols-3 gap-x-3">
        {MOVEMENT_PATTERN_OPTIONS.map((option, index) => (
          <label key={option} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-blue-100/85">
            <input
              ref={index === 0 ? firstOptionRef : undefined}
              type="radio"
              name="movementPattern"
              required
              checked={selected === option}
              onChange={() => {
                onSelect(option);
              }}
              className="size-5 shrink-0 accent-purple-500"
            />
            {formatLabel(option)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function toggle(codes: string[], code: string): string[] {
  return codes.includes(code) ? codes.filter((item) => item !== code) : [...codes, code];
}

function muscleCodes(exercise: CatalogueExercise | undefined, role: "primary" | "secondary"): string[] {
  return exercise?.muscles.filter((muscle) => muscle.role === role).map(({ code }) => code) ?? [];
}

export default function CustomExerciseDialog(props: Props) {
  const { muscles, onClose, exercise } = props;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const savingRef = useRef(false);
  const submitFocusRef = useRef<HTMLElement | null>(null);
  const movementRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(props.exercise ? props.exercise.name : props.initialName);
  const [equipment, setEquipment] = useState<EquipmentType | "">(exercise?.equipment ?? "");
  const [primary, setPrimary] = useState(() => muscleCodes(exercise, "primary"));
  const [secondary, setSecondary] = useState(() => muscleCodes(exercise, "secondary"));
  // The choice stays while the group is hidden. The request sends it only when the muscles need it.
  const [movement, setMovement] = useState(exercise?.movementPattern ?? null);
  const movementNeeded = needsMovementPattern(primary);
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

  function send(method: "POST" | "PUT", request: CustomExerciseRequest) {
    return fetch(CUSTOM_EXERCISE_API_PATH, {
      method,
      credentials: "same-origin",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
    });
  }

  /** A repeated edit with the same values is safe, so it needs no attempt ID. */
  async function update({ onUpdated }: EditProps, request: CustomExerciseRequest) {
    try {
      const response = await send("PUT", request);
      const body: unknown = await response.json();
      const result = response.ok ? parseCustomExerciseUpdateResponse(body, request.exerciseId) : null;
      if (result) {
        savingRef.current = false;
        onUpdated(result);
        return;
      }
      setFailure(readFailure(body));
    } catch {
      setFailure({ message: RETRY_MESSAGE, requestId: null });
    }
    setSavingState(false);
  }

  async function create({ unansweredAttemptsRef, onCreated }: CreateProps, request: CustomExerciseRequest) {
    const { exerciseId } = request;
    const nameKey = request.name.toLowerCase();
    try {
      const response = await send("POST", request);
      const body: unknown = await response.json();
      const created = response.ok ? parseCustomExerciseResponse(body, exerciseId) : null;
      if (created) {
        savingRef.current = false;
        onCreated(created);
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
            : movementNeeded && movement === null
              ? "Choose the movement: push, pull, or neither."
              : null;
    if (problem !== null || normalizedName === null || equipment === "") {
      setFailure({ message: problem ?? RETRY_MESSAGE, requestId: null });
      // This group can be out of view, so the focus goes to it. The message is last in the list of checks.
      if (normalizedName !== null && equipment !== "" && primary.length > 0) movementRef.current?.focus();
      return;
    }

    const values = {
      name: normalizedName,
      equipment,
      primaryMuscles: [...primary].sort(),
      secondaryMuscles: [...secondary].sort(),
      movementPattern: movementNeeded ? movement : null,
    };
    submitFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSavingState(true);
    setFailure(null);

    if (props.exercise) {
      await update(props, { version: CUSTOM_EXERCISE_REQUEST_VERSION, exerciseId: props.exercise.id, ...values });
      return;
    }
    // The same values keep their ID, so a retry after a lost answer finds the stored exercise. Changed values need a
    // new ID, because the database answers with the stored exercise for the same ID and name.
    const exerciseId = props.getAttemptId(JSON.stringify(values));
    await create(props, { version: CUSTOM_EXERCISE_REQUEST_VERSION, exerciseId, ...values });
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
          {exercise ? "Edit exercise" : "Create exercise"}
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
          {movementNeeded && <MovementField selected={movement} firstOptionRef={movementRef} onSelect={setMovement} />}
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
