import { navigate } from "astro:transitions/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openDashboard, SOFT_NAVIGATION_LIMIT_MS } from "@/lib/open-dashboard";

vi.mock("astro:transitions/client", () => ({ navigate: vi.fn() }));

const loadFullPage = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom does not allow a spy on location.assign, so replace the global that the helper reads.
  vi.stubGlobal("window", {
    location: { assign: loadFullPage },
    history: window.history,
    scrollX: 0,
    scrollY: 120,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetAllMocks();
});

test("uses the client router and no full page load when the router finishes", async () => {
  vi.mocked(navigate).mockResolvedValue();
  await openDashboard();
  vi.advanceTimersByTime(SOFT_NAVIGATION_LIMIT_MS * 2);
  expect(navigate).toHaveBeenCalledExactlyOnceWith("/dashboard");
  expect(loadFullPage).not.toHaveBeenCalled();
});

test("loads the full page once when the router hangs", () => {
  vi.mocked(navigate).mockReturnValue(new Promise(() => undefined));
  void openDashboard();
  vi.advanceTimersByTime(SOFT_NAVIGATION_LIMIT_MS - 1);
  expect(loadFullPage).not.toHaveBeenCalled();
  vi.advanceTimersByTime(SOFT_NAVIGATION_LIMIT_MS * 3);
  expect(loadFullPage).toHaveBeenCalledExactlyOnceWith("/dashboard");
});

test("loads the full page when the router fails", async () => {
  vi.mocked(navigate).mockRejectedValue(new Error("router failure"));
  await openDashboard();
  expect(loadFullPage).toHaveBeenCalledExactlyOnceWith("/dashboard");
});

test("does not pull the user back when another page opened first", () => {
  vi.mocked(navigate).mockReturnValue(new Promise(() => undefined));
  void openDashboard();
  document.dispatchEvent(new Event("astro:after-swap"));
  vi.advanceTimersByTime(SOFT_NAVIGATION_LIMIT_MS * 2);
  expect(loadFullPage).not.toHaveBeenCalled();
});

test("repairs a history entry without router state and keeps an entry that has it", async () => {
  vi.mocked(navigate).mockResolvedValue();
  history.replaceState(null, "");
  await openDashboard();
  expect(history.state).toEqual({ index: 0, scrollX: 0, scrollY: 120 });

  history.replaceState({ index: 4, scrollX: 0, scrollY: 7 }, "");
  await openDashboard();
  expect(history.state).toEqual({ index: 4, scrollX: 0, scrollY: 7 });
});
