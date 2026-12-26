import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import {
  forgetPendingCompletion,
  readPendingCompletion,
  watchPendingCompletion,
  writePendingCompletion,
  type LeftCompletion,
} from "@/lib/pending-completion";
import { clearClientToastStatus, TOAST_NOTIFICATIONS, type ToastNotification } from "@/lib/toast-notifications";

const LEFT_COMPLETION_TOAST_ID = "left-workout-completion";
/** These pages show the planned workout or the history as soon as they open. */
const WORKOUT_STATE_PAGES = new Set(["/dashboard", "/history"]);

function isCompletionResult({ message }: ToastNotification): boolean {
  return (
    message === TOAST_NOTIFICATIONS["workout-completed"].message ||
    message === TOAST_NOTIFICATIONS["workout-changed"].message
  );
}

/** Tells the user how a completion ended that was sent while they left its page. */
function reportLeftCompletion({ kind, stale }: LeftCompletion) {
  if ((kind === "completed" || kind === "changed") && stale && WORKOUT_STATE_PAGES.has(window.location.pathname)) {
    const pending = readPendingCompletion();
    if (pending && writePendingCompletion({ ...pending, answer: kind, late: false })) {
      window.location.reload();
      return;
    }
  }

  const id = LEFT_COMPLETION_TOAST_ID;
  if (kind === "unconfirmed") {
    toast.warning("We could not check if your workout was marked done. Reload the page to check again.", {
      id,
      duration: Infinity,
      icon: undefined,
    });
    return;
  }
  forgetPendingCompletion();
  // The server also asked the next dashboard to show the success message.
  clearClientToastStatus();
  if (kind === "gone") toast.dismiss(id);
  if (kind === "completed") {
    toast.success(TOAST_NOTIFICATIONS["workout-completed"].message, { id, duration: 5_000, icon: undefined });
  }
  if (kind === "changed") {
    toast.warning(TOAST_NOTIFICATIONS["workout-changed"].message, { id, duration: 5_000, icon: undefined });
  }
  if (kind === "unchanged") {
    toast.error("Your workout was not marked done. It is still planned, so you can try again on the dashboard.", {
      id,
      duration: Infinity,
      icon: undefined,
    });
  }
}

/**
 * Follows a completion that was sent while the user left its page, and shows how it ended.
 * Returns a function that stops it.
 */
export function followLeftCompletion(notification: ToastNotification | null): () => void {
  let active = true;
  const stop = () => {
    active = false;
    toast.dismiss(LEFT_COMPLETION_TOAST_ID);
  };

  if (notification && isCompletionResult(notification)) {
    forgetPendingCompletion();
    return stop;
  }
  const result = watchPendingCompletion();
  if (!result) return stop;

  if (!readPendingCompletion()?.answer) {
    toast("Marking workout done…", {
      id: LEFT_COMPLETION_TOAST_ID,
      duration: Infinity,
      icon: <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />,
    });
  }
  void result.then((leftCompletion) => {
    if (active) reportLeftCompletion(leftCompletion);
  });
  return stop;
}
