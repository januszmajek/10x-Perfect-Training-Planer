import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import PlannedWorkoutEditor from "@/components/workouts/PlannedWorkoutEditor";
import PlannedWorkoutSummary from "@/components/workouts/PlannedWorkoutSummary";
import WorkoutBuilder from "@/components/workouts/WorkoutBuilder";
import type { CatalogueExercise } from "@/lib/manual-workout-builder";
import { openDashboard } from "@/lib/open-dashboard";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";
import { DEFAULT_WORKOUT_CATALOGUE_NAVIGATION } from "@/lib/workout-catalogue-navigation";

// The mock does not change the page. This is the time between the API answer and the new page.
vi.mock("@/lib/open-dashboard", () => ({ openDashboard: vi.fn() }));

const exercise: CatalogueExercise = {
  id: "00000000-0000-4000-8000-000000000201",
  name: "Barbell Bench Press",
  equipment: "barbell",
  movementPattern: null,
  isCustom: false,
  isDeleted: false,
  muscles: [{ code: "chest", name: "Chest", role: "primary" }],
};

const plan: CurrentPlannedWorkout = {
  id: "00000000-0000-4000-8000-000000000101",
  revision: 1,
  origin: "manual",
  createdAt: "2026-09-08T09:00:00.000Z",
  exercises: [{ exerciseId: exercise.id, name: exercise.name, position: 0, sets: 3, reps: 10 }],
};

const fetchMock = vi.fn<typeof fetch>();

function persistenceFailure() {
  return Response.json({ code: "persistence_failed", requestId: "request-1" }, { status: 500 });
}

function renderBuilder() {
  render(
    <WorkoutBuilder
      locale="en"
      catalogue={[exercise]}
      initialCurrentPlan={null}
      credentialConfigured={false}
      initialPreferences={{}}
      initialCatalogueNavigation={DEFAULT_WORKOUT_CATALOGUE_NAVIGATION}
    />,
  );
}

function renderEditor() {
  render(
    <PlannedWorkoutEditor
      locale="en"
      catalogue={[exercise]}
      initialPlan={plan}
      initialCatalogueNavigation={DEFAULT_WORKOUT_CATALOGUE_NAVIGATION}
    />,
  );
}

function leavingIsBlocked() {
  return !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
}

beforeEach(() => {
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
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("a saved new workout cannot be saved again while the dashboard loads", async () => {
  const user = userEvent.setup();
  fetchMock.mockImplementation(() => Promise.resolve(Response.json({ saved: true }, { status: 201 })));
  renderBuilder();
  await user.click(screen.getByRole("button", { name: "Add Barbell Bench Press" }));
  await user.click(screen.getByRole("button", { name: "Save workout" }));

  await waitFor(() => {
    expect(openDashboard).toHaveBeenCalledOnce();
  });
  const button = await screen.findByRole("button", { name: "Saving…" });
  expect(button).toHaveProperty("disabled", true);
  await user.click(button);
  expect(fetchMock).toHaveBeenCalledOnce();
});

test("a failed save of a new workout can be tried again", async () => {
  const user = userEvent.setup();
  fetchMock.mockImplementation(() => Promise.resolve(persistenceFailure()));
  renderBuilder();
  await user.click(screen.getByRole("button", { name: "Add Barbell Bench Press" }));
  await user.click(screen.getByRole("button", { name: "Save workout" }));

  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "Save workout" })).toHaveProperty("disabled", false);
  expect(openDashboard).not.toHaveBeenCalled();
});

test("a saved edit stays locked and does not ask about unsaved changes", async () => {
  const user = userEvent.setup();
  fetchMock.mockImplementation(() => Promise.resolve(Response.json({ workoutId: plan.id, revision: 2 })));
  renderEditor();
  await user.clear(screen.getByLabelText("Sets"));
  await user.type(screen.getByLabelText("Sets"), "4");
  expect(leavingIsBlocked()).toBe(true);
  const button = screen.getByRole("button", { name: "Save changes" });
  await user.click(button);

  await waitFor(() => {
    expect(openDashboard).toHaveBeenCalledOnce();
  });
  expect(leavingIsBlocked()).toBe(false);
  expect(button).toHaveProperty("disabled", true);
  await user.click(button);
  expect(fetchMock).toHaveBeenCalledOnce();
});

test("a failed edit can be tried again and still asks about unsaved changes", async () => {
  const user = userEvent.setup();
  fetchMock.mockImplementation(() => Promise.resolve(persistenceFailure()));
  renderEditor();
  await user.clear(screen.getByLabelText("Sets"));
  await user.type(screen.getByLabelText("Sets"), "4");
  await user.click(screen.getByRole("button", { name: "Save changes" }));

  await screen.findByRole("alert");
  expect(screen.getByRole("button", { name: "Save changes" })).toHaveProperty("disabled", false);
  expect(leavingIsBlocked()).toBe(true);
  expect(openDashboard).not.toHaveBeenCalled();
});

test("a deleted workout stays locked while the dashboard loads", async () => {
  const user = userEvent.setup();
  fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
  render(<PlannedWorkoutSummary locale="en" plan={plan} catalogue={[exercise]} />);
  await user.click(screen.getByRole("button", { name: "Delete workout" }));
  const button = screen.getByRole("button", { name: "Delete permanently" });
  await user.click(button);

  await waitFor(() => {
    expect(openDashboard).toHaveBeenCalledOnce();
  });
  expect(button).toHaveProperty("disabled", true);
  await user.click(button);
  expect(fetchMock).toHaveBeenCalledOnce();
});

test("a failed delete can be tried again", async () => {
  const user = userEvent.setup();
  fetchMock.mockImplementation(() => Promise.resolve(persistenceFailure()));
  render(<PlannedWorkoutSummary locale="en" plan={plan} catalogue={[exercise]} />);
  await user.click(screen.getByRole("button", { name: "Delete workout" }));
  const button = screen.getByRole("button", { name: "Delete permanently" });
  await user.click(button);

  await waitFor(() => {
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  });
  expect(button).toHaveProperty("disabled", false);
  expect(openDashboard).not.toHaveBeenCalled();
});
