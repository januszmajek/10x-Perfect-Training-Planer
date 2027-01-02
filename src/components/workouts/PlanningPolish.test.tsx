import { act, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { useWorkoutCatalogue } from "@/components/hooks/useWorkoutCatalogue";
import PlannedWorkoutEditor from "@/components/workouts/PlannedWorkoutEditor";
import PlannedWorkoutSummary from "@/components/workouts/PlannedWorkoutSummary";
import WorkoutBuilder from "@/components/workouts/WorkoutBuilder";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";
import { DEFAULT_WORKOUT_CATALOGUE_NAVIGATION } from "@/lib/workout-catalogue-navigation";
import { EXERCISE_IDS, recoveryCatalogueExercises } from "@/test/ui/workout-fixtures";
import { openCatalogue, openDraftRow } from "@/test/ui/planning";

// Tests run outside Astro, so its client router cannot load here.
vi.mock("astro:transitions/client", () => ({ navigate: vi.fn() }));

const plan: CurrentPlannedWorkout = {
  id: "00000000-0000-4000-8000-000000000101",
  revision: 1,
  origin: "ai",
  createdAt: "2026-09-08T09:00:00.000Z",
  exercises: [{ exerciseId: EXERCISE_IDS.benchPress, name: "Barbell Bench Press", position: 0, sets: 2, reps: 5 }],
};

test("the builder shows Polish text, muscle names, and equipment", async () => {
  const user = userEvent.setup();
  render(
    <WorkoutBuilder
      locale="pl"
      catalogue={recoveryCatalogueExercises}
      credentialConfigured={false}
      initialCatalogueNavigation={DEFAULT_WORKOUT_CATALOGUE_NAVIGATION}
      initialCurrentPlan={null}
      initialPreferences={{}}
    />,
  );

  // Without a key, only the manual way is a button.
  expect(screen.getByText("Aby włączyć generowanie", { exact: false })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Wygeneruj trening" })).toBeNull();
  openCatalogue();
  expect(screen.getByRole("dialog", { name: "Dodaj ćwiczenie" })).toBeTruthy();
  expect(screen.getByText("Pokazane ćwiczenia: 3 z 3")).toBeTruthy();
  expect(screen.getByText("Zostało 48 godzin regeneracji", { exact: false })).toBeTruthy();
  const muscles = within(screen.getByRole("group", { name: "Mięśnie" })).getAllByRole("checkbox");
  expect(muscles.map((checkbox) => checkbox.parentElement?.textContent)).toEqual([
    "Biceps",
    "Czworogłowe uda",
    "Górna część pleców",
    "Klatka piersiowa",
    "Triceps",
  ]);
  expect(screen.getByRole("checkbox", { name: "Sztanga" })).toBeTruthy();

  await user.click(screen.getByRole("button", { name: "Dodaj Barbell Bench Press" }));
  expect(screen.getByText("1 ćwiczenie w planie")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Zapisz trening" })).toBeTruthy();
});

test("the editor shows Polish text", () => {
  render(
    <PlannedWorkoutEditor
      locale="pl"
      catalogue={recoveryCatalogueExercises}
      initialPlan={plan}
      initialCatalogueNavigation={DEFAULT_WORKOUT_CATALOGUE_NAVIGATION}
    />,
  );

  expect(screen.getByRole("button", { name: "Zapisz zmiany" })).toBeTruthy();
  expect(screen.getByRole("list", { name: "Ćwiczenia w szkicu treningu" })).toBeTruthy();
  openDraftRow("Barbell Bench Press");
  expect(screen.getByLabelText("Serie")).toBeTruthy();
  expect(screen.getByLabelText("Powtórzenia")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Usuń z treningu: Barbell Bench Press" })).toBeTruthy();
});

test("the plan summary shows Polish text, plural forms, and the date", () => {
  render(<PlannedWorkoutSummary locale="pl" plan={plan} />);

  expect(screen.getByRole("heading", { name: "Trening przygotowany przez AI" })).toBeTruthy();
  expect(screen.getByText("2 serie × 5 powtórzeń")).toBeTruthy();
  expect(screen.getByText(/8 wrz 2026/u)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Oznacz jako wykonany" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Edytuj trening" })).toBeTruthy();
  expect(
    screen.getByRole("heading", { name: "Trwale usunąć ten trening przygotowany przez AI?", hidden: true }),
  ).toBeTruthy();
});

test("a new custom exercise takes its place in the Polish order", () => {
  const preset = (id: string, name: string) => ({ ...recoveryCatalogueExercises[0], id, name });
  const { result } = renderHook(() =>
    useWorkoutCatalogue([preset(EXERCISE_IDS.cableRow, "Pompki"), preset(EXERCISE_IDS.squat, "Wymachy")], "pl"),
  );

  act(() => {
    result.current.addExercise({ ...preset(EXERCISE_IDS.benchPress, "Śruba"), isCustom: true });
  });

  expect(result.current.catalogue.map(({ name }) => name)).toEqual(["Pompki", "Śruba", "Wymachy"]);
});
