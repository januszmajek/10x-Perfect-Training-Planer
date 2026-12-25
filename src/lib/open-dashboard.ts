import { navigate } from "astro:transitions/client";
import { toast } from "sonner";

/**
 * Shows the dashboard through Astro's client router, without a full page load.
 * If the page cannot be fetched, the router itself falls back to a full page load.
 */
export function openDashboard(): void {
  // The catalogue filters clear the router state of the history entry. The router ignores such an entry on Back,
  // so the URL would change but the dashboard would stay on the screen.
  if (window.history.state === null) {
    window.history.replaceState({ index: 0, scrollX: window.scrollX, scrollY: window.scrollY }, "");
  }
  // Sonner outlives the page swap and would show the toasts of the old page again.
  document.addEventListener("astro:after-swap", () => toast.dismiss(), { once: true });
  void navigate("/dashboard");
}
