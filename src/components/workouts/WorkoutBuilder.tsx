import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { LocaleProvider } from "@/components/i18n";
import { useAiWorkoutPreferences } from "@/components/hooks/useAiWorkoutPreferences";
import { useRerollSelection } from "@/components/hooks/useRerollSelection";
import { useWorkoutCatalogue } from "@/components/hooks/useWorkoutCatalogue";
import PlanReplacementDialog from "@/components/workouts/PlanReplacementDialog";
import ReducedWorkoutConfirmationDialog from "@/components/workouts/ReducedWorkoutConfirmationDialog";
import WorkoutDraftEditor from "@/components/workouts/WorkoutDraftEditor";
import {
  AI_GENERATION_FAILURE_TOAST_ID,
  applyAiGenerationResponse,
  buildAiGenerationCommand,
  getAiButtonState,
  getAiPlannerRecoveryAction,
  type AiButtonState,
} from "@/lib/ai-workout-planner-state";
import {
  AI_WORKOUT_FEEDBACK_VERSION,
  acknowledgeAiWorkoutFeedbackEvent,
  type AiExercisePreference,
  type AiWorkoutFeedbackControls,
} from "@/lib/ai-workout-feedback-client";
import {
  isFullReroll,
  parseAiWorkoutGenerationResponse,
  type AiWorkoutGenerationCommand,
  type AiWorkoutGenerationResponse,
  type AiWorkoutGenerationMetadata,
} from "@/lib/ai-workout-client";
import type { AiGenerationErrorCode } from "@/lib/ai-workouts";
import type { Locale } from "@/lib/i18n/locale";
import { workoutsMessages } from "@/lib/i18n/messages/workouts";
import { AI_WORKOUT_SAVE_REQUEST_VERSION } from "@/lib/ai-workout-save-request";
import {
  MANUAL_WORKOUT_REQUEST_VERSION,
  validateDraftItems,
  type CatalogueExercise,
  type ManualWorkoutDraftItem,
} from "@/lib/manual-workout-builder";
import { openDashboard } from "@/lib/open-dashboard";
import { PLANNED_WORKOUT_API_PATH, parseCurrentPlanResponse } from "@/lib/planned-workout-client";
import { resolvePlannedWorkoutConflict } from "@/lib/planned-workout-conflict";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";
import type { WorkoutCatalogueNavigationState } from "@/lib/workout-catalogue-navigation";

interface Props {
  catalogue: CatalogueExercise[];
  initialCurrentPlan: CurrentPlannedWorkout | null;
  credentialConfigured: boolean;
  initialPreferences: Record<string, Exclude<AiExercisePreference, null>> | null;
  initialCatalogueNavigation: WorkoutCatalogueNavigationState;
  locale: Locale;
}

type DraftOrigin = "manual" | "ai";
type PendingOperation = "generate" | "save" | null;
type SaveErrorKey = keyof (typeof workoutsMessages)["en"]["builder"]["saveErrors"];
type ActiveProposal = Extract<AiWorkoutGenerationMetadata, { kind: "history_aware" }>;

interface ReducedConfirmationState {
  count: 3 | 4;
  token: string;
  /** The command that triggered `confirmation_required`; confirming resends it with the token. */
  command: AiWorkoutGenerationCommand;
}

function aiButtonHintText(state: AiButtonState, locale: Locale): string | null {
  const { hints } = workoutsMessages[locale].ai;
  switch (state.hint) {
    case null:
      return null;
    case "marked_exceeds_slots":
      return hints.marked_exceeds_slots(state.keptCount, 7 - state.keptCount);
    default:
      return hints[state.hint];
  }
}

function notifyGenerationFailure(code: AiGenerationErrorCode | "invalid_output", locale: Locale) {
  // Visual-only: the inline role="alert" already announces the full message, so the toast content is hidden from
  // assistive technology to avoid a second announcement from Sonner's polite live region.
  toast.error(<span aria-hidden="true">{workoutsMessages[locale].ai.headlines[code]}</span>, {
    id: AI_GENERATION_FAILURE_TOAST_ID,
  });
}

function toSaveErrorKey(code: AiGenerationErrorCode | "invalid_output", fallback: SaveErrorKey): SaveErrorKey {
  return Object.hasOwn(workoutsMessages.en.builder.saveErrors, code) ? (code as SaveErrorKey) : fallback;
}

function responseFailure(response: AiWorkoutGenerationResponse | null): AiWorkoutGenerationResponse {
  return response ?? { ok: false, code: "invalid_output", requestId: null };
}

export default function WorkoutBuilder({
  catalogue: initialCatalogue,
  initialCurrentPlan,
  credentialConfigured,
  initialPreferences,
  initialCatalogueNavigation,
  locale,
}: Props) {
  const messages = workoutsMessages[locale];
  const text = messages.builder;
  const aiText = messages.ai;
  const { catalogue, addExercise, updateExercise, markExerciseDeleted } = useWorkoutCatalogue(initialCatalogue, locale);
  const [draft, setDraft] = useState<ManualWorkoutDraftItem[]>([]);
  const [draftOrigin, setDraftOrigin] = useState<DraftOrigin>("manual");
  const [currentPlan, setCurrentPlan] = useState(initialCurrentPlan);
  const [pending, setPending] = useState<PendingOperation>(null);
  const [generationError, setGenerationError] = useState<AiGenerationErrorCode | "invalid_output" | null>(null);
  const [saveError, setSaveError] = useState<SaveErrorKey | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [replacementPlan, setReplacementPlan] = useState<CurrentPlannedWorkout | null>(null);
  const [replacementDialogOpen, setReplacementDialogOpen] = useState(false);
  const [reducedConfirmation, setReducedConfirmation] = useState<ReducedConfirmationState | null>(null);
  const [activeProposal, setActiveProposal] = useState<ActiveProposal | null>(null);
  const aiPreferences = useAiWorkoutPreferences(initialPreferences);
  const knownExerciseIds = useMemo(() => new Set(catalogue.map(({ id }) => id)), [catalogue]);
  const draftValid = validateDraftItems(draft, knownExerciseIds);
  const operationsPending = pending !== null;
  const activeProposalId = activeProposal?.proposalId ?? null;
  const reroll = useRerollSelection(draft);
  const aiButton = getAiButtonState({ draft, selectedIds: reroll.selected, credentialConfigured });
  const aiButtonHint = aiButtonHintText(aiButton, locale);
  const aiButtonLabel =
    aiButton.labelKey === "generate" ? aiText.generate : aiText.replaceSelected(aiButton.markedCount);
  const allMarked = draft.length > 0 && reroll.selected.size === draft.length;
  const selectionEnabled = draft.length > 0 && credentialConfigured;
  const preferenceLoadError = initialPreferences === null ? text.preferenceLoadFailed : null;
  // The key replaces the text inside the live region, so a second failure is announced too.
  const preferenceSaveError =
    aiPreferences.failedExerciseIds.size > 0 ? (
      <p key={aiPreferences.failureCount}>{text.preferenceSaveFailed}</p>
    ) : null;

  useEffect(() => {
    if (!activeProposalId) return;
    void acknowledgeAiWorkoutFeedbackEvent({
      version: AI_WORKOUT_FEEDBACK_VERSION,
      proposalId: activeProposalId,
      type: "exposure",
    });
  }, [activeProposalId]);

  async function generateWorkout(command: AiWorkoutGenerationCommand | null) {
    if (operationsPending || !credentialConfigured || !command) return;
    setPending("generate");
    setGenerationError(null);
    setSaveError(null);
    setRequestId(null);
    try {
      // The server reads preferences from the database, so a "Don't suggest" tap must be stored before it plans.
      // After a failed save the draft editor shows the error; generating would ignore the user's choice.
      if (!(await aiPreferences.queue.whenSettled())) {
        if (command.confirmationToken) setReducedConfirmation(null);
        return;
      }
      const response = await fetch("/api/workouts/ai/generate", {
        method: "POST",
        credentials: "same-origin",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(command),
      });
      let parsed: AiWorkoutGenerationResponse | null = null;
      try {
        parsed = parseAiWorkoutGenerationResponse(await response.json());
      } catch {
        parsed = null;
      }
      const transition = applyAiGenerationResponse(draft, parsed, activeProposal);
      if (!parsed?.ok && parsed?.code === "confirmation_required" && parsed.confirmationToken) {
        const triggeringCommand = { ...command };
        delete triggeringCommand.confirmationToken;
        toast.dismiss(AI_GENERATION_FAILURE_TOAST_ID);
        setReducedConfirmation({
          count: parsed.availableExerciseCount ?? 3,
          token: parsed.confirmationToken,
          command: triggeringCommand,
        });
        return;
      }
      if (transition.code) {
        // A failed confirm leaves a spent token behind; close the modal so the inline alert is reachable.
        if (command.confirmationToken) setReducedConfirmation(null);
        setGenerationError(transition.code);
        setRequestId(transition.requestId);
        if (transition.code !== "confirmation_required") notifyGenerationFailure(transition.code, locale);
      } else if (transition.draft) {
        toast.dismiss(AI_GENERATION_FAILURE_TOAST_ID);
        setDraft(transition.draft);
        setDraftOrigin("ai");
        reroll.applySuccess(
          command,
          transition.draft.map(({ exerciseId }) => exerciseId),
        );
        setActiveProposal(transition.activeProposal);
        aiPreferences.queue.dismissFailures();
        setReducedConfirmation(null);
        setRequestId(null);
      }
    } catch {
      if (command.confirmationToken) setReducedConfirmation(null);
      setGenerationError("provider_unavailable");
      notifyGenerationFailure("provider_unavailable", locale);
    } finally {
      setPending(null);
    }
  }

  async function refreshCurrentPlan(): Promise<CurrentPlannedWorkout | null> {
    const response = await fetch(PLANNED_WORKOUT_API_PATH, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    });
    if (!response.ok) throw new Error("REFRESH_FAILED");
    const current = parseCurrentPlanResponse(await response.json());
    if (current === undefined) throw new Error("REFRESH_INVALID");
    return current;
  }

  async function handleSaveConflict(code: "confirmation_required" | "stale_plan", failureRequestId: string | null) {
    try {
      const transition = resolvePlannedWorkoutConflict(code, await refreshCurrentPlan());
      if (transition.kind === "latest-plan-missing") {
        setCurrentPlan(null);
        setReplacementPlan(null);
        setReplacementDialogOpen(false);
        setSaveError("latestPlanMissing");
        return;
      }
      setCurrentPlan(transition.latestPlan);
      setReplacementPlan(transition.latestPlan);
      setReplacementDialogOpen(true);
      setRequestId(failureRequestId);
    } catch {
      setSaveError("latestPlanLoadFailed");
      setRequestId(failureRequestId);
    }
  }

  async function submitSave(replaceExisting: boolean, expectedPlan: CurrentPlannedWorkout | null) {
    if (!draftValid || operationsPending || (replaceExisting && !expectedPlan)) return;
    let saved = false;
    setPending("save");
    setSaveError(null);
    setRequestId(null);
    const path = draftOrigin === "ai" ? "/api/workouts/ai/save" : "/api/workouts/manual";
    try {
      const manualRequest = {
        version: MANUAL_WORKOUT_REQUEST_VERSION,
        replaceExisting,
        expectedWorkoutId: replaceExisting ? (expectedPlan?.id ?? null) : null,
        expectedRevision: replaceExisting ? (expectedPlan?.revision ?? null) : null,
        exercises: draft,
      };
      const request =
        draftOrigin === "ai"
          ? {
              ...manualRequest,
              version: AI_WORKOUT_SAVE_REQUEST_VERSION,
              proposalId: activeProposal?.proposalId ?? null,
            }
          : manualRequest;
      const response = await fetch(path, {
        method: "POST",
        credentials: "same-origin",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (response.ok) {
        saved = true;
        void openDashboard();
        return;
      }
      let parsed: AiWorkoutGenerationResponse | null = null;
      try {
        parsed = parseAiWorkoutGenerationResponse(await response.json());
      } catch {
        parsed = null;
      }
      const failure = responseFailure(parsed);
      if (failure.ok) throw new Error("UNEXPECTED_SUCCESS_RESPONSE");
      setRequestId(failure.requestId);
      if (failure.code === "confirmation_required" || failure.code === "stale_plan") {
        setSaveError(toSaveErrorKey(failure.code, "planChanged"));
        await handleSaveConflict(failure.code, failure.requestId);
      } else {
        setReplacementDialogOpen(false);
        setSaveError(toSaveErrorKey(failure.code, "notSaved"));
      }
    } catch {
      setReplacementDialogOpen(false);
      setSaveError("network");
    } finally {
      // Stay locked until the dashboard replaces this page, so a second tap cannot save again.
      if (!saved) setPending(null);
    }
  }

  function startSave() {
    if (!draftValid || operationsPending) return;
    if (currentPlan) {
      setReplacementPlan(currentPlan);
      setReplacementDialogOpen(true);
      return;
    }
    void submitSave(false, null);
  }

  const feedback: AiWorkoutFeedbackControls | undefined =
    initialPreferences === null
      ? undefined
      : { preferences: aiPreferences.preferences, onPreferenceChange: aiPreferences.queue.toggle };

  return (
    <LocaleProvider locale={locale}>
      <div className="space-y-6">
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5 shadow-2xl shadow-black/10 backdrop-blur-xl sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-white">{aiText.heading}</p>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-blue-100/65">{aiText.description}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              {selectionEnabled && (
                <button
                  type="button"
                  disabled={operationsPending}
                  onClick={() => {
                    if (allMarked) reroll.clearSelection();
                    else reroll.markAll(draft);
                  }}
                  className="min-h-11 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {allMarked ? aiText.unmarkAll : aiText.markAll}
                </button>
              )}
              <button
                type="button"
                disabled={operationsPending || !aiButton.enabled}
                onClick={() =>
                  void generateWorkout(
                    buildAiGenerationCommand({
                      draft,
                      selectedIds: reroll.selected,
                      excludedIds: reroll.excluded,
                      activeProposal,
                    }),
                  )
                }
                className="min-h-11 rounded-lg bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                {pending === "generate" ? aiText.generating : aiButtonLabel}
              </button>
            </div>
          </div>
          {aiButtonHint && <p className="mt-3 text-sm text-blue-100/70">{aiButtonHint}</p>}
          {!credentialConfigured && (
            <p className="mt-4 text-sm text-amber-100">
              {aiText.keyPrompt(
                <a key="account" className="underline underline-offset-2" href="/account">
                  {aiText.accountLink}
                </a>,
              )}
            </p>
          )}
          {generationError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-50"
            >
              <p>{aiText.errors[generationError]}</p>
              {getAiPlannerRecoveryAction(generationError) === "account" && (
                <a className="mt-2 inline-flex underline underline-offset-2" href="/account">
                  {aiText.goToAccount}
                </a>
              )}
              {requestId && (
                <p className="mt-2 text-xs text-amber-100/70">
                  {messages.supportRequestId} {requestId}
                </p>
              )}
            </div>
          )}
        </section>

        <ReducedWorkoutConfirmationDialog
          confirmation={reducedConfirmation}
          pending={operationsPending}
          variant={
            reducedConfirmation?.command.reroll && !isFullReroll(reducedConfirmation.command.reroll)
              ? "partial"
              : "full"
          }
          onCancel={() => {
            if (!operationsPending) setReducedConfirmation(null);
          }}
          onConfirm={(confirmationToken) => {
            if (!reducedConfirmation) return;
            void generateWorkout({ ...reducedConfirmation.command, confirmationToken });
          }}
        />

        <WorkoutDraftEditor
          catalogue={catalogue}
          draft={draft}
          pending={operationsPending}
          saveLabel={pending === "save" ? messages.saving : text.saveWorkout}
          error={saveError && text.saveErrors[saveError]}
          originalProposalExerciseIds={activeProposal?.originalExerciseIds}
          feedback={feedback}
          preferenceError={preferenceLoadError ?? preferenceSaveError}
          rerollSelection={selectionEnabled ? { selectedIds: reroll.selected, onToggle: reroll.toggle } : undefined}
          initialCatalogueNavigation={initialCatalogueNavigation}
          onChange={(nextDraft) => {
            setDraft(nextDraft);
            setSaveError(null);
            setRequestId(null);
          }}
          onInteraction={(interaction) => {
            if (!activeProposal) return;
            void acknowledgeAiWorkoutFeedbackEvent({
              version: AI_WORKOUT_FEEDBACK_VERSION,
              proposalId: activeProposal.proposalId,
              ...interaction,
            });
          }}
          onExerciseCreated={addExercise}
          onExerciseUpdated={updateExercise}
          onExerciseDeleted={markExerciseDeleted}
          onSave={startSave}
          onCancel={() => {
            if (!operationsPending) void openDashboard();
          }}
        />
        {requestId && !generationError && (
          <p className="text-xs text-red-100/70">
            {messages.supportRequestId} {requestId}
          </p>
        )}

        <PlanReplacementDialog
          plan={replacementPlan}
          open={replacementDialogOpen}
          pending={operationsPending}
          draftValid={draftValid}
          onCancel={() => {
            setReplacementDialogOpen(false);
          }}
          onConfirm={(plan) => {
            void submitSave(true, plan);
          }}
        />
      </div>
    </LocaleProvider>
  );
}
