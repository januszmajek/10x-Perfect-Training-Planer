import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import type { Locale } from "@/lib/i18n/locale";
import { notificationsMessages } from "@/lib/i18n/messages/notifications";
import {
  forgetPendingCompletion,
  readPendingCompletion,
  watchPendingCompletion,
  writePendingCompletion,
  type LeftCompletion,
} from "@/lib/pending-completion";
import { clearClientToastStatus, type ToastNotification } from "@/lib/toast-notifications";

const LEFT_COMPLETION_TOAST_ID = "left-workout-completion";
/** These pages show the planned workout or the history as soon as they open. */
const WORKOUT_STATE_PAGES = new Set(["/dashboard", "/history"]);

function isCompletionResult({ status }: ToastNotification): boolean {
  return status === "workout-completed" || status === "workout-changed";
}

/** Tells the user how a completion ended that was sent while they left its page. */
function reportLeftCompletion({ kind, stale }: LeftCompletion, locale: Locale) {
  const text = notificationsMessages[locale];
  if ((kind === "completed" || kind === "changed") && stale && WORKOUT_STATE_PAGES.has(window.location.pathname)) {
    const pending = readPendingCompletion();
    if (pending && writePendingCompletion({ ...pending, answer: kind, late: false })) {
      window.location.reload();
      return;
    }
  }

  const id = LEFT_COMPLETION_TOAST_ID;
  if (kind === "unconfirmed") {
    toast.warning(text.completion.unconfirmed, {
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
    toast.success(text.toasts["workout-completed"].message, { id, duration: 5_000, icon: undefined });
  }
  if (kind === "changed") {
    toast.warning(text.toasts["workout-changed"].message, { id, duration: 5_000, icon: undefined });
  }
  if (kind === "unchanged") {
    toast.error(text.completion.unchanged, {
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
export function followLeftCompletion(notification: ToastNotification | null, locale: Locale): () => void {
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
    toast(notificationsMessages[locale].completion.marking, {
      id: LEFT_COMPLETION_TOAST_ID,
      duration: Infinity,
      icon: <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />,
    });
  }
  void result.then((leftCompletion) => {
    if (active) reportLeftCompletion(leftCompletion, locale);
  });
  return stop;
}
