import { useEffect, useRef, useState } from "react";
import type { TransitionBeforePreparationEvent } from "astro:transitions/client";

/** A request can hang without an error. After this time the user can send the form again. */
export const SUBMIT_RETRY_AFTER_MS = 15_000;

type SubmitStatus = "idle" | "pending" | "connection-lost";

/**
 * Sends one request per submit for a plain form POST. `useFormStatus` cannot do this: it reports pending only for
 * forms with a React action function.
 */
export function useSingleSubmit() {
  const formRef = useRef<HTMLFormElement>(null);
  const retryTimerRef = useRef<number | null>(null);
  const [status, setStatus] = useState<SubmitStatus>("idle");

  function finish(nextStatus: SubmitStatus) {
    if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
    retryTimerRef.current = null;
    setStatus(nextStatus);
  }

  /** Returns false when a request is already running. The caller must then cancel the submit event. */
  function startSubmit(): boolean {
    if (retryTimerRef.current !== null) return false;
    retryTimerRef.current = window.setTimeout(() => {
      finish("idle");
    }, SUBMIT_RETRY_AFTER_MS);
    setStatus("pending");
    return true;
  }

  useEffect(() => {
    // The ClientRouter sends the form with fetch. When that fails, it opens the form action with GET, which is a 404
    // page for these API routes. Stay on the form instead, so that the user can try again.
    function keepFormAfterLostConnection(event: Event) {
      const navigation = event as TransitionBeforePreparationEvent;
      if (!navigation.formData || !formRef.current?.contains(navigation.sourceElement ?? null)) return;
      const load = navigation.loader;
      navigation.loader = async () => {
        await load();
        if (!navigation.defaultPrevented || navigation.signal.aborted) return;
        finish("connection-lost");
        // The ClientRouter continues with its GET request when the loader ends, so this loader must not end.
        await new Promise<never>(() => undefined);
      };
    }

    document.addEventListener("astro:before-preparation", keepFormAfterLostConnection);
    return () => {
      document.removeEventListener("astro:before-preparation", keepFormAfterLostConnection);
      if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
    };
  }, []);

  return { formRef, startSubmit, pending: status === "pending", connectionLost: status === "connection-lost" };
}
