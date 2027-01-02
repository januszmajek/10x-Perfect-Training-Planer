import type { AiGenerationErrorCode } from "../../../ai-workouts.ts";
import type { CustomExerciseErrorCode } from "../../../custom-exercises.ts";
import type { WorkoutErrorCode } from "../../../planned-workouts.ts";

type GenerationCode = AiGenerationErrorCode | "invalid_output";

const generationErrors: Record<GenerationCode, string> = {
  validation_failed: "The generation request could not be validated. Reload the page and try again.",
  unauthenticated: "Your session is no longer available. Sign in again before generating a workout.",
  origin_rejected: "The generation request was rejected by the security check. Reload the page before trying again.",
  persistence_failed: "Workout planning is temporarily unavailable. Your draft is unchanged.",
  confirmation_required: "A planned workout needs confirmation before it can be replaced.",
  stale_confirmation: "That reduced-workout confirmation is no longer valid. Generate again to refresh it.",
  insufficient_recovered_candidates:
    "Fewer than three exercises are eligible after recovery and personalization filters. Keep planning manually.",
  replacement_not_feasible:
    "No eligible replacements fit the exercises you kept — exercises you already replaced in this draft are not offered again. Your draft is unchanged; mark fewer exercises, use Mark all to start over with a fresh workout (this clears earlier replacements), or edit manually.",
  stale_plan: "Your planned workout changed elsewhere. Refresh it before saving this draft.",
  history_aware_not_available:
    "Personalized AI planning is next. This balanced starter is available only before your first completed workout.",
  key_not_configured: "Add an OpenRouter key in Account before generating a workout.",
  key_encryption_unavailable: "Key configuration is temporarily unavailable. Your draft is unchanged.",
  key_rejected: "Your OpenRouter key was rejected. Remove it in Account, then add a new key before trying again.",
  rate_limited: "Your OpenRouter key is rate limited. Wait a moment, then generate again.",
  timeout: "Generation took too long. Your draft is unchanged; try again when you are ready.",
  provider_unavailable: "The AI provider is temporarily unavailable. Your draft is unchanged; try again.",
  invalid_output: "The AI response was not a valid balanced workout. Your draft is unchanged; try again.",
  catalogue_context_too_large: "The workout catalogue could not be prepared for generation.",
  model_not_configured: "AI workout generation is temporarily unavailable. Your draft is unchanged.",
};

/** Short toast headlines; the inline alert keeps the full guidance and request ID. */
const generationHeadlines: Record<GenerationCode, string> = {
  validation_failed: "Workout generation failed",
  unauthenticated: "Workout generation failed",
  origin_rejected: "Workout generation failed",
  persistence_failed: "Workout generation failed",
  confirmation_required: "Workout generation failed",
  stale_confirmation: "Workout generation failed",
  insufficient_recovered_candidates: "Workout generation failed",
  replacement_not_feasible: "No eligible replacements",
  stale_plan: "Workout generation failed",
  history_aware_not_available: "Workout generation failed",
  key_not_configured: "Check your OpenRouter key",
  key_encryption_unavailable: "Workout generation failed",
  key_rejected: "Check your OpenRouter key",
  rate_limited: "OpenRouter rate limit reached",
  timeout: "Generation took too long",
  provider_unavailable: "The AI provider is unavailable",
  invalid_output: "The AI returned an unbalanced workout",
  catalogue_context_too_large: "Workout generation failed",
  model_not_configured: "Workout generation failed",
};

const saveErrors: Record<
  | "validation_failed"
  | "unauthenticated"
  | "origin_rejected"
  | "persistence_failed"
  | "stale_plan"
  | "confirmation_required"
  | "latestPlanMissing"
  | "latestPlanLoadFailed"
  | "planChanged"
  | "notSaved"
  | "network",
  string
> = {
  validation_failed:
    "The workout could not be validated. Review every sets and reps value. If an exercise was deleted elsewhere, remove it from this workout.",
  unauthenticated: "Your session is no longer available. Sign in again before saving this draft.",
  origin_rejected: "The save request was rejected by the security check. Reload this page before trying again.",
  persistence_failed: "The workout could not be saved. Your draft and existing plan are unchanged; try again.",
  stale_plan: "The planned workout changed before replacement. Review the latest plan and confirm again.",
  confirmation_required: "A planned workout already exists. Review it and confirm replacement.",
  latestPlanMissing:
    "The latest planned workout is no longer available. Your draft is preserved; save again to create it.",
  latestPlanLoadFailed:
    "The planned workout changed, but the latest plan could not be loaded. Your draft is still available.",
  planChanged: "The planned workout changed before it could be saved.",
  notSaved: "The workout could not be saved. Your draft is unchanged.",
  network: "The network request did not complete. Your draft and existing plan are unchanged; try again.",
};

const editorApiErrors: Record<WorkoutErrorCode, string> = {
  validation_failed: saveErrors.validation_failed,
  confirmation_required: "A replacement confirmation is required before saving this workout.",
  stale_plan: "This workout changed elsewhere. Your draft is preserved so you can review the latest plan.",
  unauthenticated: saveErrors.unauthenticated,
  origin_rejected: saveErrors.origin_rejected,
  persistence_failed: "The workout could not be saved. Your draft is unchanged; try again.",
};

const exerciseRetry = "The exercise could not be saved. Your values are still here; try again.";

const customExerciseErrors: Record<CustomExerciseErrorCode | "retry" | "maybeSaved", string> = {
  validation_failed: "The exercise could not be validated. Check the name and the muscle groups, then try again.",
  confirmation_required: exerciseRetry,
  stale_plan: exerciseRetry,
  unauthenticated: "Your session is no longer available. Sign in again before saving an exercise.",
  origin_rejected: "The request was rejected by the security check. Reload this page before trying again.",
  persistence_failed: exerciseRetry,
  name_taken: "An exercise with this name already exists. Choose a different name.",
  not_found: "This exercise no longer exists. Reload the page to update the list.",
  retry: exerciseRetry,
  maybeSaved:
    "Your earlier attempt with this name was possibly saved. Enter the earlier values again, or choose a different name.",
};

export const workouts = {
  builderPage: {
    title: "Workout builder | Perfect Training Planner",
    heading: "Next workout",
    loadFailedHeading: "The workout builder could not be loaded",
    loadFailedText: "Your existing plan was not changed. Refresh the page to try again or return to the dashboard.",
  },
  editorPage: {
    title: "Edit planned workout | Perfect Training Planner",
    heading: "Edit your workout",
    loadFailedHeading: "Your planned workout could not be loaded",
    loadFailedText: "No workout data was changed. Retry loading the editor or return to your dashboard.",
  },
  tryAgain: "Try again",
  returnToDashboard: "Return to dashboard",
  saving: "Saving…",
  keepEditing: "Keep editing",
  supportRequestId: "Support request ID:",
  ai: {
    heading: "AI workout proposal",
    description: "Generate a balanced full-body proposal, then adjust every exercise and prescription before saving.",
    markAll: "Mark all",
    unmarkAll: "Unmark all",
    generate: "Generate workout",
    replaceSelected: (count: number) => (count === 0 ? "Replace selected" : `Replace selected (${count})`),
    generating: "Generating…",
    keyPrompt: <T>(accountLink: T) => ["Add an OpenRouter key in ", accountLink, " to enable generation."],
    accountLink: "Account",
    goToAccount: "Go to Account",
    hints: {
      mark_to_replace: "Mark exercises to replace them, or use Mark all for a new workout.",
      too_many_kept: "Keep at most 6 exercises when replacing.",
      marked_exceeds_slots: (keptCount: number, markLimit: number) =>
        `AI workouts hold at most 7 exercises — with ${keptCount} kept, mark at most ${markLimit}.`,
      invalid_kept_prescription: "Fix the highlighted sets/reps before replacing.",
    },
    errors: generationErrors,
    headlines: generationHeadlines,
  },
  builder: {
    saveWorkout: "Save workout",
    saveErrors,
    preferenceLoadFailed: "Your recommendation preferences could not be loaded. Reload the page to try again.",
    preferenceSaveFailed: "Your preference could not be saved. This draft is unchanged; try again.",
    listOnlyNotice: (maximum: number, name: string) =>
      `Your workout already has ${maximum} exercises, so “${name}” was only added to the exercise list.`,
  },
  editor: {
    saveChanges: "Save changes",
    reviewConflict: "Review conflict",
    apiErrors: editorApiErrors,
    localErrors: {
      latestLoadFailed:
        "The workout changed, but the latest plan could not be loaded. Your draft is still available to retry.",
      invalidPrescriptions: "Fix the highlighted prescriptions before saving. Your draft has not changed.",
      network: "The network request did not complete. Your draft is unchanged; try again.",
    },
    conflict: {
      eyebrow: "Plan changed elsewhere",
      title: "Review the durable plan before overwriting it",
      description:
        "Your local draft is preserved. Choose the latest saved plan or explicitly overwrite the revision shown here.",
      localDraft: "Your local draft",
      latestPlan: "Latest saved plan",
      overwrite: "Overwrite with my changes",
      loadLatest: "Load latest",
    },
    discard: {
      eyebrow: "Discard changes",
      title: "Leave this workout edit?",
      description: "Your unsaved changes will be discarded and cannot be recovered.",
      confirm: "Discard changes",
    },
  },
  replacementDialog: {
    eyebrow: "Replacement confirmation",
    title: "Replace the current planned workout?",
    description:
      "This draft is still local. It will replace this plan only if its current revision still matches the one shown here.",
    confirm: "Replace planned workout",
    replacing: "Replacing…",
  },
  reducedDialog: {
    title: "Generate a smaller workout?",
    full: (count: number) =>
      `Only ${count} recovery-compatible exercises are available right now. You can keep planning manually, or generate a workout with exactly that many exercises.`,
    partial: (count: number) =>
      `Only ${count} exercises fit right now, including the ones you kept (exercises you already replaced are not offered again). You can keep planning manually, or generate a workout with exactly that many exercises.`,
    keepPlanning: "Keep planning manually",
    generate: "Generate smaller workout",
  },
  filters: {
    close: "Close filters",
    heading: "Filters",
    reset: "Reset filters",
    searchLabel: "Search by name",
    searchPlaceholder: "e.g. squat",
    muscles: "Muscles",
    musclesSelected: (count: number) => (count === 0 ? "Muscles" : `Muscles (${count} selected)`),
    equipment: "Equipment",
    equipmentSelected: (count: number) => (count === 0 ? "Equipment" : `Equipment (${count} selected)`),
  },
  catalogue: {
    heading: "Find Exercises",
    openFilters: "Filters",
    sort: {
      "not-sorted": "Sort: Default",
      "ready-first": "Sort: Ready first",
      "recovering-first": "Sort: Recovery first",
    },
    /** Each one names the current order and the next one. */
    sortHint: {
      "not-sorted": "Recovery order: Not sorted. Activate to show Ready to go first.",
      "ready-first": "Recovery order: Ready to go first. Activate to show Muscles need recovery first.",
      "recovering-first": "Recovery order: Muscles need recovery first. Activate to show Not sorted.",
    },
    createExercise: "Create exercise",
    shown: (shown: number, total: number) => `${shown} of ${total} exercises shown`,
    listLabel: "Filtered exercise catalogue",
    groups: { ready: "Ready to go", recovering: "Muscles need recovery" },
    noMatches: "No exercises match these filters",
    sameMuscles: "Same muscles",
    otherMuscles: "Other exercises",
  },
  card: {
    custom: "Custom",
    recovering: "recovering",
    muscleGroups: (name: string) => `${name} muscle groups`,
    remainingHours: (hours: number) => `${hours}h`,
    recoveryRemaining: (hours: number) => `${hours} hour${hours === 1 ? "" : "s"} of recovery time remaining`,
    actions: {
      Add: (name: string) => `Add ${name}`,
      Added: (name: string) => `Added ${name}`,
      Replace: (name: string) => `Replace ${name}`,
      Current: (name: string) => `Current ${name}`,
    },
    preferenceGroup: (name: string) => `Recommendation preference for ${name}`,
    like: (name: string) => `Like ${name}`,
    likeTitle: "Like for future AI proposals",
    dontRecommend: (name: string) => `Don't recommend ${name}`,
    dontRecommendTitle: "Don't recommend in future AI proposals",
    edit: (name: string) => `Edit ${name}`,
    delete: (name: string) => `Delete ${name}`,
  },
  draft: {
    addExercise: "Add exercise",
    start: "Start workout",
    showPlan: "Show my plan",
    inPlan: (count: number) => (count === 1 ? "1 exercise in your plan" : `${count} exercises in your plan`),
    chooseMyself: "Choose exercises myself",
    heading: "Your Exercise Order",
    replacing: (name: string) => `Replacing ${name}. Choose an available catalogue exercise.`,
    replacingUnnamed: "Replacing this exercise. Choose an available catalogue exercise.",
    cancelReplace: "Cancel replace",
    selected: (count: number, maximum: number) => `${count} of ${maximum} exercises selected`,
    empty: "Your draft is empty",
    listLabel: "Workout draft exercises",
    unknownExercise: "Unknown exercise",
    replaceWithAiFor: (name: string) => `Replace with AI: ${name}`,
    replaceWithAi: "Replace with AI",
    sets: "Sets",
    reps: "Reps",
    invalidPrescription: (maxSets: number, maxReps: number) =>
      `Use whole values: sets 1–${maxSets} and reps 1–${maxReps}.`,
    moveExerciseUp: (name: string) => `Move ${name} up`,
    moveUnknownUp: "Move exercise up",
    moveUp: "Move up",
    moveExerciseDown: (name: string) => `Move ${name} down`,
    moveUnknownDown: "Move exercise down",
    moveDown: "Move down",
    replaceExercise: (name: string) => `Replace ${name}`,
    replaceUnknown: "Replace exercise",
    replace: "Replace",
    cancelReplacement: "Cancel replacement",
    removeExercise: (name: string) => `Remove ${name}`,
    removeUnknown: "Remove exercise",
    remove: "Remove",
  },
  customExercise: {
    createTitle: "Create exercise",
    editTitle: "Edit exercise",
    name: "Exercise name",
    equipment: "Equipment",
    chooseEquipment: "Choose equipment",
    primaryMuscles: "Primary muscles",
    secondaryMuscles: "Secondary muscles (optional)",
    movement: "Movement",
    movementHelp: "Push: bench press. Pull: row. Neither: biceps curl.",
    movements: { push: "Push", pull: "Pull", neither: "Neither" },
    save: "Save exercise",
    errors: customExerciseErrors,
    problems: {
      name: (maximum: number) => `Enter a name of 1 to ${maximum} characters without hidden characters.`,
      equipment: "Choose the equipment.",
      primary: "Choose at least one primary muscle group.",
      movement: "Choose the movement: push, pull, or neither.",
    },
  },
  deleteExercise: {
    title: (name: string) => `Delete “${name}”?`,
    description: "You cannot add it to a workout again. Saved workouts and history keep it.",
    draftKept:
      "It stays in this workout, because your saved plan contains it. If you remove it, you cannot add it again.",
    draftRemoved: "It also goes out of your unsaved workout.",
    confirm: "Delete exercise",
    deleting: "Deleting…",
    errors: {
      retry: "The exercise could not be deleted. Try again.",
      unauthenticated: "Your session is no longer available. Sign in again before deleting an exercise.",
      origin_rejected: "The request was rejected by the security check. Reload this page before trying again.",
    },
  },
};

export type WorkoutsMessages = typeof workouts;
