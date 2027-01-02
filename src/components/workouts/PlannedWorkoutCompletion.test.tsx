import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import StatusToast from "@/components/StatusToast";
import PlannedWorkoutSummary from "@/components/workouts/PlannedWorkoutSummary";
import { readPendingCompletion, writePendingCompletion } from "@/lib/pending-completion";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";

vi.mock("@/lib/open-dashboard", () => ({ openDashboard: vi.fn() }));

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
  render(<StatusToast locale="en" />);
  return render(<PlannedWorkoutSummary locale="en" plan={plan} catalogue={[]} />);
}

function markDone() {
  fireEvent.click(screen.getByRole("button", { name: "Mark done" }));
  fireEvent.click(screen.getByRole("button", { name: "Record 1 exercise" }));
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
  window.localStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
  // The request stays open, so each test sees only what was sent.
  fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));
  // jsdom does not implement modal dialogs.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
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
  Reflect.deleteProperty(document, "visibilityState");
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

test("leaving the page after a swipe sends the request at once", () => {
  const card = renderDashboard();
  markDone();
  drag(undoToast(), 60, 0);
  fireEvent.pointerUp(undoToast(), { pointerId: 1 });
  expect(fetchMock).not.toHaveBeenCalled();
  fireEvent(window, new Event("pagehide"));
  card.unmount();
  expectOneCompletionRequest();
  wait(20_000);
  expectOneCompletionRequest();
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

test("a card that is removed without leaving the page sends nothing", () => {
  const card = renderDashboard();
  markDone();
  const closeButton = screen.getByRole("button", { name: "Close toast" });
  card.unmount();
  fireEvent.click(closeButton);
  wait(20_000);
  expect(fetchMock).not.toHaveBeenCalled();
});

function hideTab() {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  fireEvent(document, new Event("visibilitychange"));
}

test("Finish now sends the request at once, and a second press or a later leave adds none", () => {
  renderDashboard();
  markDone();
  const finishNow = screen.getByRole("button", { name: "Finish now" });
  expect(document.activeElement?.textContent).toBe("Undo");
  fireEvent.click(finishNow);
  expectOneCompletionRequest();
  fireEvent.click(finishNow);
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  wait(1_000);
  expect(screen.getByText("Marking workout done…")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  hideTab();
  fireEvent(window, new Event("pagehide"));
  wait(20_000);
  expectOneCompletionRequest();
});

test.each([
  ["the tab is hidden", hideTab],
  ["the page unloads", () => fireEvent(window, new Event("pagehide"))],
])("when %s, the request goes at once and survives the page", (_case, leave) => {
  renderDashboard();
  markDone();
  leave();
  expectOneCompletionRequest();
  expect(fetchMock.mock.calls[0][1]?.keepalive).toBe(true);
  expect(readPendingCompletion()).toMatchObject({ workoutId: plan.id, revision: 3 });
  wait(20_000);
  expectOneCompletionRequest();
});

test("leaving after Undo, or without Mark done, sends nothing", () => {
  renderDashboard();
  hideTab();
  markDone();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  hideTab();
  fireEvent(window, new Event("pagehide"));
  wait(20_000);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(readPendingCompletion()).toBeNull();
});

/** The event that Astro's router sends before it loads the next page. */
function openLink() {
  const loader = vi.fn(() => Promise.resolve());
  const navigation = Object.assign(new Event("astro:before-preparation"), { loader: loader });
  fireEvent(document, navigation);
  const loaded = navigation.loader();
  return { loader, loaded };
}

test("a link waits for the answer and passes it to the next page", async () => {
  let answer: (response: Response) => void = () => undefined;
  fetchMock.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  renderDashboard();
  markDone();
  const { loader, loaded } = openLink();
  expectOneCompletionRequest();
  await act(() => vi.advanceTimersByTimeAsync(1_000));
  expect(loader).not.toHaveBeenCalled();
  answer(new Response(null, { status: 204 }));
  await act(() => loaded);
  expect(loader).toHaveBeenCalledOnce();
  expect(readPendingCompletion()).toMatchObject({ answer: "completed", late: false });
  expectOneCompletionRequest();
});

test("a link waits at most three seconds, and a late answer is marked as late", async () => {
  let answer: (response: Response) => void = () => undefined;
  fetchMock.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
  renderDashboard();
  markDone();
  const { loader, loaded } = openLink();
  await act(() => vi.advanceTimersByTimeAsync(3_000));
  await act(() => loaded);
  expect(loader).toHaveBeenCalledOnce();
  answer(new Response(null, { status: 204 }));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(readPendingCompletion()).toMatchObject({ answer: "completed", late: true });
});

test("a completion that failed on the way out is reported on the next page", async () => {
  fetchMock.mockImplementation((_url, options) =>
    Promise.resolve(
      options?.method === "PATCH"
        ? Response.json({ code: "unauthenticated", requestId: "request-1" }, { status: 401 })
        : Response.json({ currentPlan: plan, expectedWorkoutState: "planned" }),
    ),
  );
  renderDashboard();
  markDone();
  await act(() => openLink().loaded);
  expect(readPendingCompletion()?.answer).toBe("failed");
  cleanup();

  renderDashboard();
  await act(() => vi.dynamicImportSettled());
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(screen.getByText(/Your workout was not marked done/u)).toBeDefined();
  expect(screen.getByRole("button", { name: "Mark done" })).toHaveProperty("disabled", false);
  expect(readPendingCompletion()).toBeNull();
});

test("a page that loads before the save ends does not offer the old plan", async () => {
  let state = { currentPlan: plan as CurrentPlannedWorkout | null, expectedWorkoutState: "planned" };
  fetchMock.mockImplementation(() => Promise.resolve(Response.json(state)));
  writePendingCompletion({ workoutId: plan.id, revision: plan.revision, sentAt: Date.now() });
  // The history page would load again here, so use a page that only shows the message.
  window.history.replaceState(null, "", "/workouts/new");
  renderDashboard();
  await act(() => vi.dynamicImportSettled());
  await act(() => vi.advanceTimersByTimeAsync(1_000));
  expect(screen.getByRole("button", { name: "Mark done" })).toHaveProperty("disabled", true);
  expect(screen.getByText("Marking workout done…")).toBeDefined();
  state = { currentPlan: null, expectedWorkoutState: "completed" };
  await act(() => vi.advanceTimersByTimeAsync(2_000));
  expect(screen.getByText("Your workout was marked done and moved to completed history.")).toBeDefined();
  expect(screen.getByRole("button", { name: "Mark done" })).toHaveProperty("disabled", true);
  expect(readPendingCompletion()).toBeNull();
  expect(fetchMock.mock.calls.every(([, options]) => options?.method !== "PATCH")).toBe(true);
});

test("a page that finds no completion after ten seconds says so and unlocks the plan", async () => {
  fetchMock.mockImplementation(() =>
    Promise.resolve(Response.json({ currentPlan: plan, expectedWorkoutState: "planned" })),
  );
  writePendingCompletion({ workoutId: plan.id, revision: plan.revision, sentAt: Date.now() });
  renderDashboard();
  await act(() => vi.dynamicImportSettled());
  await act(() => vi.advanceTimersByTimeAsync(9_000));
  expect(screen.getByRole("button", { name: "Mark done" })).toHaveProperty("disabled", true);
  await act(() => vi.advanceTimersByTimeAsync(4_000));
  expect(screen.getByText(/Your workout was not marked done/u)).toBeDefined();
  expect(screen.getByRole("button", { name: "Mark done" })).toHaveProperty("disabled", false);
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
