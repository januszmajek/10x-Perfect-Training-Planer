import { useEffect, useRef, useState, type RefObject, type SyntheticEvent } from "react";
import { useLocale } from "@/components/i18n";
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
import { commonMessages } from "@/lib/i18n/messages/common";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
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

type Problem = keyof (typeof workoutsMessages)["en"]["customExercise"]["problems"];
type ErrorKey = keyof (typeof workoutsMessages)["en"]["customExercise"]["errors"];

/** A key, so that the text follows the language. */
interface Failure {
  message: { error: ErrorKey } | { problem: Problem };
  requestId: string | null;
}

/** Without a limit, a request that never ends would lock the dialog and the unsaved workout behind it. */
const SAVE_TIMEOUT_MS = 15_000;

const FIELD_CLASS = "mt-2 min-h-11 w-full rounded-lg border border-border bg-popover px-3 py-2 text-foreground";

function readFailure(value: unknown): Failure {
  if (typeof value !== "object" || value === null) return { message: { error: "retry" }, requestId: null };
  const { code, requestId } = value as { code?: unknown; requestId?: unknown };
  return {
    message: {
      error:
        typeof code === "string" && Object.hasOwn(workoutsMessages.en.customExercise.errors, code)
          ? (code as CustomExerciseErrorCode)
          : "retry",
    },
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
      <legend className="text-foreground text-sm font-semibold">{legend}</legend>
      <div className="mt-1 grid grid-cols-2 gap-x-3 sm:grid-cols-3">
        {muscles.map(([code, name]) => {
          const disabled = unavailable?.includes(code) ?? false;
          return (
            <label
              key={code}
              className={cn(
                "text-muted-foreground flex min-h-11 cursor-pointer items-center gap-2 text-sm",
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
                className="accent-primary size-5 shrink-0"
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
  const text = workoutsMessages[useLocale()].customExercise;

  return (
    <fieldset aria-describedby="custom-exercise-movement-help">
      <legend className="text-foreground text-sm font-semibold">{text.movement}</legend>
      <p id="custom-exercise-movement-help" className="text-muted-foreground mt-1 text-xs">
        {text.movementHelp}
      </p>
      <div className="mt-1 grid grid-cols-[repeat(3,minmax(max-content,1fr))] gap-x-3">
        {MOVEMENT_PATTERN_OPTIONS.map((option, index) => (
          <label key={option} className="text-muted-foreground flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input
              ref={index === 0 ? firstOptionRef : undefined}
              type="radio"
              name="movementPattern"
              required
              checked={selected === option}
              onChange={() => {
                onSelect(option);
              }}
              className="accent-primary size-5 shrink-0"
            />
            {text.movements[option]}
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
  const locale = useLocale();
  const messages = workoutsMessages[locale];
  const text = messages.customExercise;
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
      setFailure({ message: { error: "retry" }, requestId: null });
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
          ? { ...next, message: { error: "maybeSaved" } }
          : next,
      );
    } catch {
      unansweredAttemptsRef.current.set(exerciseId, nameKey);
      setFailure({ message: { error: "retry" }, requestId: null });
    }
    setSavingState(false);
  }

  async function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (savingRef.current) return;

    const normalizedName = normalizeCustomExerciseName(name);
    const problem: Problem | null =
      normalizedName === null
        ? "name"
        : equipment === ""
          ? "equipment"
          : primary.length === 0
            ? "primary"
            : movementNeeded && movement === null
              ? "movement"
              : null;
    if (problem !== null || normalizedName === null || equipment === "") {
      setFailure({ message: problem ? { problem } : { error: "retry" }, requestId: null });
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

  function failureText({ message }: Failure): string {
    if ("error" in message) return text.errors[message.error];
    if (message.problem === "name") return text.problems.name(MAX_CUSTOM_EXERCISE_NAME_LENGTH);
    return text.problems[message.problem];
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="custom-exercise-title"
      className="border-border bg-popover text-foreground backdrop:bg-scrim m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] max-w-[36rem] scroll-pb-48 overflow-y-auto overscroll-contain rounded-2xl border p-0"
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
          {exercise ? text.editTitle : text.createTitle}
        </h2>
        <fieldset disabled={saving} className="min-w-0 space-y-5">
          <label className="text-foreground block text-sm font-semibold">
            {text.name}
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
          <label className="text-foreground block text-sm font-semibold">
            {text.equipment}
            <select
              value={equipment}
              onChange={(event) => {
                setEquipment(HISTORY_EQUIPMENT_OPTIONS.find((option) => option === event.target.value) ?? "");
              }}
              className={FIELD_CLASS}
            >
              <option value="">{text.chooseEquipment}</option>
              {HISTORY_EQUIPMENT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {commonMessages[locale].equipment[option]}
                </option>
              ))}
            </select>
          </label>
          <MuscleGroupField
            legend={text.primaryMuscles}
            muscles={muscles}
            selected={primary}
            onToggle={(code) => {
              setPrimary((current) => toggle(current, code));
              setSecondary((current) => current.filter((item) => item !== code));
            }}
          />
          {movementNeeded && <MovementField selected={movement} firstOptionRef={movementRef} onSelect={setMovement} />}
          <MuscleGroupField
            legend={text.secondaryMuscles}
            muscles={muscles}
            selected={secondary}
            unavailable={primary}
            onToggle={(code) => {
              setSecondary((current) => toggle(current, code));
            }}
          />
        </fieldset>
        {/* Stays in view at the end of a long form, but not on a short screen, where it would cover the fields. */}
        <div className="border-border bg-popover sticky bottom-0 -mx-5 -mb-5 space-y-3 border-t p-5 sm:-mx-6 sm:-mb-6 sm:px-6 [@media(max-height:32rem)]:static">
          {failure && (
            <div
              role="alert"
              className="border-destructive/35 bg-destructive/8 text-destructive rounded-xl border px-4 py-3 text-sm"
            >
              <p>{failureText(failure)}</p>
              {failure.requestId && (
                <p className="text-destructive mt-1 text-xs">
                  {messages.supportRequestId} {failure.requestId}
                </p>
              )}
            </div>
          )}
          <div className="flex flex-row-reverse gap-3">
            <button
              type="submit"
              disabled={saving}
              className="bg-primary min-h-11 flex-1 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-45 sm:flex-none"
            >
              {saving ? messages.saving : text.save}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="border-border min-h-11 flex-1 rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-45 sm:flex-none"
            >
              {commonMessages[locale].cancel}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
