import type { WorkoutErrorCode } from "../../../planned-workouts.ts";

const completionErrors: Record<WorkoutErrorCode | "unchanged" | "unconfirmed", string> = {
  validation_failed: "The completion request could not be validated. Reload the dashboard before trying again.",
  confirmation_required: "This completion request could not be confirmed. Reload the dashboard before trying again.",
  stale_plan: "This planned workout changed before it could be marked done. The dashboard has been refreshed.",
  unauthenticated: "Your session is no longer available. Sign in again before marking this workout done.",
  origin_rejected:
    "The completion request was rejected by the security check. Reload the dashboard before trying again.",
  persistence_failed: "The workout could not be marked done. Your planned workout is unchanged; try again.",
  unchanged: "The completion did not finish. Your planned workout is still available to retry.",
  unconfirmed: "Completion could not be confirmed. Reload the dashboard before trying again.",
};

const deleteErrors: Record<WorkoutErrorCode | "network", string> = {
  validation_failed: "The deletion request could not be validated. Reload the dashboard before trying again.",
  confirmation_required: "This operation requires confirmation. Reopen the deletion dialog and try again.",
  stale_plan: "This planned workout changed before it could be deleted. The dashboard has been refreshed.",
  unauthenticated: "Your session is no longer available. Sign in again before deleting this workout.",
  origin_rejected: "The deletion request was rejected by the security check. Reload the dashboard before trying again.",
  persistence_failed: "The workout could not be deleted. Your planned workout is unchanged; try again.",
  network: "The network request did not complete. Your planned workout is unchanged; try again.",
};

export const plan = {
  page: {
    title: "Dashboard | Perfect Training Planner",
    heading: "Dashboard",
    loadFailedHeading: "Your planned workout could not be loaded",
    loadFailedText: "Refresh the page to try again. No workout data was changed.",
    emptyHeading: "No planned workout yet",
    emptyText:
      "Generate a balanced starter with AI or choose exercises yourself to create an ordered sets-and-reps plan.",
  },
  origin: { manual: "Manual plan", ai: "AI-generated plan" },
  created: "Created",
  creationTimeUnavailable: "Creation time unavailable",
  markDone: "Mark done",
  editWorkout: "Edit workout",
  buildReplacement: "Build replacement",
  deleteWorkout: "Delete workout",
  exerciseListLabel: "Planned workout exercises",
  prescription: (sets: number, reps: number) =>
    `${sets} ${sets === 1 ? "set" : "sets"} × ${reps} ${reps === 1 ? "rep" : "reps"}`,
  supportRequestId: "Support request ID:",
  completion: {
    scheduled: "Workout will be marked done in five seconds.",
    announcement:
      "Workout will be marked done in five seconds, or when you leave this page. Undo and Finish now are available.",
    marking: "Marking workout done…",
    markingAnnouncement: "Marking workout done.",
    finishNow: "Finish now",
    undo: "Undo",
    errors: completionErrors,
  },
  deleteDialog: {
    eyebrow: "Delete planned workout",
    title: {
      manual: "Permanently delete this manual plan?",
      ai: "Permanently delete this ai-generated plan?",
    },
    description: (count: number) =>
      `This removes all ${count} ${count === 1 ? "exercise" : "exercises"} from this planned workout. This cannot be undone.`,
    cancel: "Cancel",
    confirm: "Delete permanently",
    deleting: "Deleting…",
    errors: deleteErrors,
  },
};

export type PlanMessages = typeof plan;
