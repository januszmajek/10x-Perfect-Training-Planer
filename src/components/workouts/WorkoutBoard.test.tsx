import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import PlannedWorkoutSummary from "@/components/workouts/PlannedWorkoutSummary";
import { openDashboard } from "@/lib/open-dashboard";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";
import { catalogueExercises, EXERCISE_IDS } from "@/test/ui/workout-fixtures";

vi.mock("@/lib/open-dashboard", () => ({ openDashboard: vi.fn() }));

const PLAN_ID = "00000000-0000-4000-8000-000000000099";
const ids = [EXERCISE_IDS.benchPress, EXERCISE_IDS.cableRow];

function planOf(exerciseIds: readonly string[], revision = 3): CurrentPlannedWorkout {
  return {
    id: PLAN_ID,
    revision,
    origin: "manual",
    createdAt: "2026-09-08T10:00:00.000Z",
    exercises: exerciseIds.map((exerciseId, position) => ({
      exerciseId,
      name: catalogueExercises.find(({ id }) => id === exerciseId)?.name ?? "",
      position,
      sets: 3,
      reps: 10,
    })),
  };
}

const fetchMock = vi.fn<typeof fetch>();
const user = userEvent.setup();

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
  // jsdom does not implement modal dialogs.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

function renderBoard(plan = planOf(ids)) {
  return render(<PlannedWorkoutSummary locale="en" plan={plan} catalogue={catalogueExercises} />);
}

const press = (name: string) => user.click(screen.getByRole("button", { name }));
const lanes = () => within(screen.getByRole("list", { name: "Workout in progress" })).getAllByRole("listitem");
const methods = () => fetchMock.mock.calls.map(([, options]) => options?.method ?? "GET");
const body = (index: number): unknown => JSON.parse(fetchMock.mock.calls[index][1]?.body as string);

async function startAndSkipSecond() {
  renderBoard();
  await press("Start workout");
  await press("Mark Barbell Bench Press as done");
  await press("Skip Cable Row");
}

test("Later, Done, and a reload keep the order and the progress", async () => {
  const { unmount } = renderBoard();
  await press("Start workout");
  await press("Do Barbell Bench Press later");
  expect(lanes()[0].textContent).toContain("Cable Row");
  await press("Mark Cable Row as done");
  unmount();

  renderBoard();
  expect(lanes()[0].getAttribute("data-state")).toBe("done");
  expect(lanes()[1].textContent).toContain("Barbell Bench Press");
  expect(lanes()[1].getAttribute("aria-current")).toBe("step");
});

test("a swap offers an exercise that is not on the board and keeps the sets", async () => {
  renderBoard();
  await press("Start workout");
  await press("Swap Barbell Bench Press");
  await user.click(screen.getByRole("button", { name: /^Bodyweight Squat/ }));
  expect(lanes()[0].textContent).toContain("Bodyweight Squat");
  expect(lanes()[0].textContent).toContain("3 sets × 10 reps");
});

test("the skipped exercise goes out of the plan before the completion, and a double tap saves once", async () => {
  let answer: (response: Response) => void = () => undefined;
  fetchMock.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
  await startAndSkipSecond();
  await press("Finish");
  expect(screen.getByRole("checkbox", { name: /Cable Row/ })).toHaveProperty("checked", false);
  const record = screen.getByRole("button", { name: "Record 1 exercise" });
  act(() => {
    record.click();
    record.click();
  });
  expect(methods()).toEqual(["PUT"]);
  expect(body(0)).toEqual({
    version: 1,
    expectedWorkoutId: PLAN_ID,
    expectedRevision: 3,
    exercises: [{ exerciseId: EXERCISE_IDS.benchPress, sets: 3, reps: 10 }],
  });

  await act(async () => {
    answer(Response.json({ workoutId: PLAN_ID, revision: 4 }));
    await Promise.resolve();
  });
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  // Leaving the page ends the five seconds for an undo.
  await vi.waitFor(() => {
    expect(screen.queryByRole("button", { name: "Saving…" })).toBeNull();
  });
  act(() => {
    window.dispatchEvent(new Event("pagehide"));
  });
  expect(methods()).toEqual(["PUT", "PATCH"]);
  expect(body(1)).toEqual({ version: 1, expectedWorkoutId: PLAN_ID, expectedRevision: 4 });
  await vi.waitFor(() => {
    expect(window.localStorage.getItem(`ptp-workout-session:${PLAN_ID}`)).toBeNull();
  });
});

test("a failed save completes nothing and keeps the progress for a new try", async () => {
  fetchMock.mockResolvedValueOnce(
    Response.json({ code: "persistence_failed", requestId: "request-7" }, { status: 503 }),
  );
  await startAndSkipSecond();
  await press("Finish");
  await press("Record 1 exercise");
  expect((await screen.findByRole("alert")).textContent).toContain("request-7");
  expect(methods()).toEqual(["PUT"]);
  expect(lanes().map((lane) => lane.getAttribute("data-state"))).toEqual(["done", "skipped"]);
  expect(screen.getByRole("button", { name: "Record 1 exercise" })).toHaveProperty("disabled", false);
});

test("a reload between the save and the completion shows the same board", async () => {
  fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));
  await startAndSkipSecond();
  await press("Finish");
  await press("Record 1 exercise");
  cleanup();

  // The server saved the shorter plan, but the page never got the answer.
  renderBoard(planOf([EXERCISE_IDS.benchPress], 4));
  expect(lanes().map((lane) => lane.getAttribute("data-state"))).toEqual(["done", "skipped"]);
  expect(screen.queryByText(/The plan changed/)).toBeNull();
});

test("a plan that changed in another place opens the new plan and completes nothing", async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ code: "stale_plan", requestId: "x" }, { status: 409 }));
  fetchMock.mockResolvedValueOnce(Response.json({ currentPlan: planOf([EXERCISE_IDS.squat], 9) }));
  await startAndSkipSecond();
  await press("Finish");
  await press("Record 1 exercise");
  await vi.waitFor(() => {
    expect(openDashboard).toHaveBeenCalledOnce();
  });
  expect(methods()).not.toContain("PATCH");
});

test("with every exercise skipped, nothing can be recorded and the plan can wait", async () => {
  renderBoard();
  await press("Start workout");
  await press("Skip Barbell Bench Press");
  await press("Skip Cable Row");
  await press("Finish");
  expect(screen.getByRole("button", { name: "Record 0 exercises" })).toHaveProperty("disabled", true);
  await press("Keep the plan for later");
  expect(screen.getByRole("button", { name: "Start workout" })).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a blocked storage does not stop the workout, and the board says so", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  renderBoard();
  await press("Start workout");
  await press("Mark Barbell Bench Press as done");
  expect(lanes()[0].getAttribute("data-state")).toBe("done");
  expect(screen.getByText(/This browser does not store data/)).toBeTruthy();
});
