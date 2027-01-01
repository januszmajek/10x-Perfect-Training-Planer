export const notifications = {
  /** The accessible names of the toast list and of the close button. */
  region: "Notifications",
  close: "Close toast",
  toasts: {
    "account-created": { title: "Account created", message: "Your account was created successfully." },
    "workout-saved": { title: "Workout saved", message: "Your manual workout was saved successfully." },
    "ai-workout-saved": { title: "AI workout saved", message: "Your AI-generated workout was saved successfully." },
    "workout-updated": { title: "Workout updated", message: "Your planned workout was updated successfully." },
    "workout-deleted": { title: "Workout deleted", message: "Your planned workout was deleted." },
    "workout-completed": {
      title: "Workout completed",
      message: "Your workout was marked done and moved to completed history.",
    },
    "workout-changed": { title: "Workout changed", message: "Your planned workout changed elsewhere." },
    saved: { title: "API key saved", message: "Your OpenRouter key was saved." },
    removed: { title: "API key removed", message: "Your OpenRouter key was removed." },
    invalid: { title: "Invalid API key", message: "Enter an API key and try again." },
    rejected: { title: "API key rejected", message: "The key could not be verified. Check it and try again." },
    retry: {
      title: "Verification unavailable",
      message: "Key verification is temporarily unavailable. Your existing key was not changed.",
    },
    unavailable: {
      title: "Encryption unavailable",
      message: "Key encryption is unavailable. Your existing key was not changed.",
    },
    error: { title: "Account update failed", message: "The account update could not be completed. Please try again." },
    "language-saved": { title: "Language saved", message: "Your language was saved." },
    "language-failed": { title: "Language not saved", message: "Your language could not be saved. Please try again." },
  },
  completion: {
    marking: "Marking workout done…",
    unconfirmed: "We could not check if your workout was marked done. Reload the page to check again.",
    unchanged: "Your workout was not marked done. It is still planned, so you can try again on the dashboard.",
  },
};

export type NotificationsMessages = typeof notifications;
