import { useEffect, useLayoutEffect } from "react";
import { toast } from "sonner";
import { LocaleProvider } from "@/components/i18n";
import { Toaster } from "@/components/ui/sonner";
import type { Locale } from "@/lib/i18n/locale";
import { notificationsMessages } from "@/lib/i18n/messages/notifications";
import type { ToastNotification } from "@/lib/toast-notifications";

interface Props {
  notification?: ToastNotification | null;
  locale: Locale;
}

/** The same key as in pending-completion.ts. An import would make every page load more files. */
const PENDING_COMPLETION_KEY = "ptp-pending-completion";

function hasPendingCompletion(): boolean {
  try {
    return window.localStorage.getItem(PENDING_COMPLETION_KEY) !== null;
  } catch {
    return false;
  }
}

export default function StatusToast({ notification = null, locale }: Props) {
  const text = notificationsMessages[locale];
  // Sonner outlives a client-side page change and shows its open toasts again on the next page. A layout effect
  // cleans up at once, so it cannot remove a toast of the next page.
  useLayoutEffect(
    () => () => {
      toast.dismiss();
    },
    [],
  );

  useEffect(() => {
    if (!notification) return;

    toast[notification.kind](notification.message, { duration: 5_000 });
  }, [notification]);

  useEffect(() => {
    if (!hasPendingCompletion()) return;

    let active = true;
    let stop: (() => void) | undefined;
    import("@/lib/left-completion").then(
      ({ followLeftCompletion }) => {
        if (active) stop = followLeftCompletion(notification, locale);
      },
      () => undefined, // The next page tries again.
    );
    return () => {
      active = false;
      stop?.();
    };
  }, [notification, locale]);

  return (
    <LocaleProvider locale={locale}>
      <Toaster
        closeButton
        duration={5_000}
        position="top-right"
        theme="dark"
        containerAriaLabel={text.region}
        closeButtonAriaLabel={text.close}
      />
    </LocaleProvider>
  );
}
