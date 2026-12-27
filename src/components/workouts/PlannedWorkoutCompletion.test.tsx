import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import StatusToast from "@/components/StatusToast";
import PlannedWorkoutSummary from "@/components/workouts/PlannedWorkoutSummary";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";

const plan: CurrentPlannedWorkout = {
  id: "00000000-0000-4000-8000-000000000101",
  revision: 3,
  origin: "manual",
  createdAt: "2026-09-08T09:00:00.000Z",
  exercises: [
    {
      exerciseId: "00000000-0000-4000-8000-000000000201",
      name: "Barbell Bench Press",
      position: 0,
      sets: 3,
      reps: 10,
    },
  ],
};

const fetchMock = vi.fn<typeof fetch>();

/** Lets React render between small steps, because Sonner starts some timers in effects. */
function wait(milliseconds: number) {
  for (let left = milliseconds; left > 0; left -= 50) {
    act(() => {
      vi.advanceTimersByTime(Math.min(left, 50));
    });
  }
}

/** Sonner mounts its toast list apart from the card, as on the real page. */
function renderDashboard() {
  render(<StatusToast />);
  return render(<PlannedWorkoutSummary plan={plan} />);
}

function markDone() {
  fireEvent.click(screen.getByRole("button", { name: "Mark done" }));
  wait(100);
}

function undoToast() {
  const element = document.querySelector<HTMLElement>(".completion-action-toast");
  if (!element) throw new Error("The Undo toast is not shown.");
  return element;
}

function drag(element: HTMLElement, x: number, y: number) {
  fireEvent.pointerDown(element, { clientX: 100, clientY: 100, pointerId: 1 });
  // The first move only locks the direction of the swipe.
  fireEvent.pointerMove(element, { clientX: 100 + x / 2, clientY: 100 + y / 2, pointerId: 1 });
  fireEvent.pointerMove(element, { clientX: 100 + x, clientY: 100 + y, pointerId: 1 });
  wait(1_000);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  // The request stays open, so each test sees only what was sent.
  fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));
  // jsdom does not implement pointer capture.
  Object.defineProperty(HTMLElement.prototype, "setPointerCapture", { configurable: true, value: () => undefined });
});

afterEach(() => {
  cleanup();
  toast.dismiss();
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  Reflect.deleteProperty(HTMLElement.prototype, "setPointerCapture");
});

function expectOneCompletionRequest() {
  expect(fetchMock).toHaveBeenCalledOnce();
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/workouts/planned");
  expect(options?.method).toBe("PATCH");
  expect(options?.body).toBe(JSON.stringify({ version: 1, expectedWorkoutId: plan.id, expectedRevision: 3 }));
}

test("without a user action, the request goes once and only after five seconds", () => {
  renderDashboard();
  markDone();
  wait(4_899);
  expect(fetchMock).not.toHaveBeenCalled();
  wait(1);
  expectOneCompletionRequest();
  wait(20_000);
  expectOneCompletionRequest();
});

test("closing the toast with its button sends the request at once, and only once", () => {
  renderDashboard();
  markDone();
  const closeButton = screen.getByRole("button", { name: "Close toast" });
  fireEvent.click(closeButton);
  expectOneCompletionRequest();
  fireEvent.click(closeButton);
  wait(1_000);
  // The closed toast must not take the progress message with it.
  expect(screen.getByText("Marking workout done…")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  wait(20_000);
  expectOneCompletionRequest();
});

test.each([
  ["to the right", 60, 0],
  ["up", 0, -60],
])("swiping the toast away %s keeps the five seconds, and the request goes once", (_direction, x, y) => {
  renderDashboard();
  markDone();
  drag(undoToast(), x, y);
  fireEvent.pointerUp(undoToast(), { pointerId: 1 });
  wait(1_000);
  expect(document.querySelector(".completion-action-toast")).toBeNull();
  wait(2_899);
  expect(fetchMock).not.toHaveBeenCalled();
  wait(1);
  expectOneCompletionRequest();
  wait(20_000);
  expectOneCompletionRequest();
});

test("leaving the page after a swipe sends nothing", () => {
  const card = renderDashboard();
  markDone();
  drag(undoToast(), 60, 0);
  fireEvent.pointerUp(undoToast(), { pointerId: 1 });
  card.unmount();
  wait(20_000);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("Escape does not shorten the Undo time", () => {
  renderDashboard();
  markDone();
  fireEvent.keyDown(screen.getByRole("button", { name: "Undo" }), { key: "Escape", code: "Escape" });
  wait(4_899);
  expect(fetchMock).not.toHaveBeenCalled();
  wait(1);
  expectOneCompletionRequest();
});

test("a short drag keeps the toast and the Undo time", () => {
  renderDashboard();
  markDone();
  drag(undoToast(), 20, 0);
  fireEvent.pointerUp(undoToast(), { pointerId: 1 });
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  wait(20_000);
  expect(fetchMock).not.toHaveBeenCalled();
});

test.each([0, 4_899])("Undo after a further %i ms sends nothing and unlocks the card", (delay) => {
  renderDashboard();
  markDone();
  wait(delay);
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  wait(20_000);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Mark done" })).toHaveProperty("disabled", false);
});

test("a tap on Undo sends nothing after the browser cancelled a swipe", () => {
  renderDashboard();
  markDone();
  drag(undoToast(), 40, 0);
  fireEvent.pointerCancel(undoToast(), { pointerId: 1 });
  const undo = screen.getByRole("button", { name: "Undo" });
  fireEvent.pointerDown(undo, { pointerId: 2 });
  wait(50);
  fireEvent.pointerUp(undo, { pointerId: 2 });
  fireEvent.click(undo);
  wait(20_000);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("closing the toast after Undo sends nothing", () => {
  renderDashboard();
  markDone();
  const closeButton = screen.getByRole("button", { name: "Close toast" });
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  fireEvent.click(closeButton);
  wait(20_000);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("Mark done works again after Undo", () => {
  renderDashboard();
  markDone();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  wait(1_000);
  markDone();
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Close toast" }));
  expectOneCompletionRequest();
});

test.each([
  ["this toast", () => toast.dismiss("workout-completion")],
  ["all toasts", () => toast.dismiss()],
])("code that dismisses %s does not shorten the Undo time", (_target, dismiss) => {
  renderDashboard();
  markDone();
  dismiss();
  wait(4_899);
  expect(document.querySelector(".completion-action-toast")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  wait(1);
  expectOneCompletionRequest();
});

test("a toast that replaces the Undo toast does not shorten the Undo time", () => {
  renderDashboard();
  markDone();
  toast("Another message", { id: "workout-completion" });
  wait(1_000);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("leaving the page sends nothing, also when the user closes the remaining toast", () => {
  const card = renderDashboard();
  markDone();
  const closeButton = screen.getByRole("button", { name: "Close toast" });
  card.unmount();
  fireEvent.click(closeButton);
  wait(20_000);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("in a hidden tab, the request goes once after five seconds", () => {
  renderDashboard();
  markDone();
  vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  fireEvent(document, new Event("visibilitychange"));
  wait(4_899);
  expect(fetchMock).not.toHaveBeenCalled();
  wait(1);
  expectOneCompletionRequest();
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  fireEvent(document, new Event("visibilitychange"));
  wait(20_000);
  expectOneCompletionRequest();
});

test("a failed request after closing the toast unlocks the card for a new try", async () => {
  fetchMock.mockImplementation(() =>
    Promise.resolve(Response.json({ code: "persistence_failed", requestId: "request-1" }, { status: 500 })),
  );
  renderDashboard();
  markDone();
  fireEvent.click(screen.getByRole("button", { name: "Close toast" }));
  await act(() => vi.advanceTimersByTimeAsync(0));
  wait(1_000);
  expect(screen.getByRole("alert").textContent).toContain("Your planned workout is unchanged");
  expect(screen.queryByText("Marking workout done…")).toBeNull();
  expectOneCompletionRequest();
  markDone();
  fireEvent.click(screen.getByRole("button", { name: "Close toast" }));
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
