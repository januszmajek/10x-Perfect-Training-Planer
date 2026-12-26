import {
  classifyCompletionReconciliation,
  parseCompletionReconciliationResponse,
  PLANNED_WORKOUT_API_PATH,
} from "./planned-workout-client.ts";

/** The longest time that a completion request may still be on its way after the user left the page. */
export const PENDING_COMPLETION_LIMIT_MS = 10_000;
const STORAGE_KEY = "ptp-pending-completion";
const RECENT_MS = 60_000;

/**
 * A completion request whose answer the user has not seen yet. It is kept in localStorage, because the page that sent
 * the request can be gone before the answer comes.
 */
export interface PendingCompletion {
  workoutId: string;
  revision: number;
  sentAt: number;
  /** The answer, when it came after the user left the page. */
  answer?: "completed" | "changed" | "failed";
  /** The next page was requested before the answer came, so it can show old data. */
  late?: boolean;
}

export interface LeftCompletion {
  kind: "completed" | "changed" | "unchanged" | "unconfirmed" | "gone";
  /** The page can show data from before the completion. */
  stale: boolean;
}

export function readPendingCompletion(): PendingCompletion | null {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    if (typeof value !== "object" || value === null) return null;
    const pending = value as PendingCompletion;
    const valid =
      typeof pending.workoutId === "string" &&
      typeof pending.revision === "number" &&
      typeof pending.sentAt === "number";
    return valid ? pending : null;
  } catch {
    return null;
  }
}

/** Returns false when the browser does not allow storage. */
export function writePendingCompletion(pending: PendingCompletion): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
    return true;
  } catch {
    return false;
  }
}

export function forgetPendingCompletion(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without storage there is nothing to forget.
  }
}

async function checkOnServer(pending: PendingCompletion): Promise<LeftCompletion["kind"]> {
  try {
    const response = await fetch(
      `${PLANNED_WORKOUT_API_PATH}?expectedWorkoutId=${encodeURIComponent(pending.workoutId)}`,
      { headers: { Accept: "application/json" }, credentials: "same-origin" },
    );
    if (!response.ok) return "unconfirmed";
    const state = parseCompletionReconciliationResponse(await response.json());
    if (!state) return "unconfirmed";
    if (state.expectedWorkoutState === "absent") {
      // Much later, or for another account on this device, the message would only confuse.
      return Date.now() - pending.sentAt < RECENT_MS ? "changed" : "gone";
    }
    const result = classifyCompletionReconciliation(state, pending.workoutId, pending.revision);
    return result === "indeterminate" ? "unconfirmed" : result;
  } catch {
    return "unconfirmed";
  }
}

async function settle(first: PendingCompletion): Promise<LeftCompletion> {
  for (let delay = 250; ; delay = Math.min(delay * 2, 2_000)) {
    const current = readPendingCompletion();
    const pending = current?.sentAt === first.sentAt ? current : first;
    if (pending.answer === "completed" || pending.answer === "changed") {
      return { kind: pending.answer, stale: first.answer === undefined || pending.late === true };
    }
    const kind = await checkOnServer(pending);
    if (kind !== "unchanged" && kind !== "unconfirmed") return { kind, stale: true };
    // "Unchanged" is final only when the request can no longer be on its way.
    if (
      (pending.answer === "failed" && kind === "unchanged") ||
      Date.now() - pending.sentAt >= PENDING_COMPLETION_LIMIT_MS
    ) {
      return { kind, stale: false };
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

let watched: { sentAt: number; result: Promise<LeftCompletion> } | null = null;

/** Finds out how a completion ended after the user left its page. All parts of a page share one check. */
export function watchPendingCompletion(): Promise<LeftCompletion> | null {
  const pending = readPendingCompletion();
  if (!pending) return null;
  if (watched?.sentAt !== pending.sentAt || pending.answer !== undefined) {
    watched = { sentAt: pending.sentAt, result: settle(pending) };
  }
  return watched.result;
}
