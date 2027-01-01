import type { APIContext } from "astro";
import type { Locale } from "./i18n/locale.ts";
import { notificationsMessages } from "./i18n/messages/notifications.ts";

const TOAST_COOKIE_NAME = "ptp-toast-status";
const TOAST_COOKIE_MAX_AGE_SECONDS = 60;

export type ToastKind = "error" | "info" | "success" | "warning";

/** The text of each status is in the `notifications` messages. */
const TOAST_KINDS = {
  "account-created": "success",
  "workout-saved": "success",
  "ai-workout-saved": "success",
  "workout-updated": "success",
  "workout-deleted": "success",
  "workout-completed": "success",
  "workout-changed": "warning",
  saved: "success",
  removed: "success",
  invalid: "error",
  rejected: "error",
  retry: "error",
  unavailable: "error",
  error: "error",
  "language-saved": "success",
  "language-failed": "error",
} as const satisfies Record<string, ToastKind>;

export type ToastStatus = keyof typeof TOAST_KINDS;

export const TOAST_STATUSES = Object.keys(TOAST_KINDS) as ToastStatus[];

export interface ToastNotification {
  status: ToastStatus;
  kind: ToastKind;
  title: string;
  message: string;
}

type CookieStore = Pick<APIContext["cookies"], "delete" | "get" | "set">;

export function isToastStatus(value: string | undefined): value is ToastStatus {
  return value !== undefined && value in TOAST_KINDS;
}

export function getToastNotification(status: ToastStatus | null, locale: Locale): ToastNotification | null {
  if (!status) return null;
  return { status, kind: TOAST_KINDS[status], ...notificationsMessages[locale].toasts[status] };
}

export function setToastStatus(cookies: CookieStore, status: ToastStatus, secure: boolean): void {
  cookies.set(TOAST_COOKIE_NAME, status, {
    httpOnly: false,
    maxAge: TOAST_COOKIE_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure,
  });
}

export function hasToastStatus(cookies: Pick<APIContext["cookies"], "has">): boolean {
  return cookies.has(TOAST_COOKIE_NAME);
}

export function consumeToastStatus(cookies: CookieStore): ToastStatus | null {
  const value = cookies.get(TOAST_COOKIE_NAME)?.value;
  // A late delete could remove a message that another request set after this request started.
  if (value === undefined) return null;
  cookies.delete(TOAST_COOKIE_NAME, { path: "/" });
  return isToastStatus(value) ? value : null;
}

export function setClientToastStatus(status: ToastStatus): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${TOAST_COOKIE_NAME}=${encodeURIComponent(status)}; Path=/; Max-Age=${TOAST_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

export function clearClientToastStatus(): void {
  document.cookie = `${TOAST_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}
