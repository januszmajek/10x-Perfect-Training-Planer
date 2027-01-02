import { navigate } from "astro:transitions/client";

const DASHBOARD_PATH = "/dashboard";

/** The longest wait for the client router before the browser loads the full page itself. */
export const SOFT_NAVIGATION_LIMIT_MS = 10_000;

/**
 * Shows the dashboard through Astro's client router, without a full page load.
 *
 * It only reads a page, so it can never repeat a write. If the router fails or takes too long, the browser loads the
 * full page. If the user opens another page first, that page wins.
 */
export function openDashboard(): Promise<void> {
  return openPage(DASHBOARD_PATH);
}

/** Shows the workout in progress in the same way. */
export function openSession(): Promise<void> {
  return openPage("/workouts/session");
}

async function openPage(path: string): Promise<void> {
  const loadFullPage = () => {
    window.location.assign(path);
  };
  const timer = window.setTimeout(loadFullPage, SOFT_NAVIGATION_LIMIT_MS);
  const stopTimer = () => {
    window.clearTimeout(timer);
  };
  document.addEventListener("astro:after-swap", stopTimer, { once: true });

  try {
    // The catalogue filters clear the router state of the history entry. The router ignores such an entry on Back,
    // so the URL would change but the dashboard would stay on the screen.
    if (window.history.state === null) {
      window.history.replaceState({ index: 0, scrollX: window.scrollX, scrollY: window.scrollY }, "");
    }
    // This also ends when the user opens another page, or when the router starts a full page load itself.
    await navigate(path);
  } catch {
    loadFullPage();
  } finally {
    stopTimer();
  }
}
