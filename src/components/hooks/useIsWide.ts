import { useSyncExternalStore } from "react";

/** The same width as the `xl` breakpoint, where the line-up gets its own column. */
const WIDE_QUERY = "(min-width: 80rem)";

function subscribe(listener: () => void) {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", listener);
  return () => {
    query.removeEventListener("change", listener);
  };
}

/** Null on the server, which does not know the width. Render both layouts then and let CSS show one of them. */
export function useIsWide(): boolean | null {
  return useSyncExternalStore<boolean | null>(
    subscribe,
    () => typeof window.matchMedia !== "function" || window.matchMedia(WIDE_QUERY).matches,
    () => null,
  );
}
