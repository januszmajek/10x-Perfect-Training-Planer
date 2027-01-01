import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import WorkoutHistory from "@/components/workouts/WorkoutHistory";
import type { CompletedWorkoutHistoryEntry } from "@/lib/workout-history-client";

afterEach(() => {
  vi.unstubAllGlobals();
});

function entries(count: number): CompletedWorkoutHistoryEntry[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `00000000-0000-0000-0000-00000000010${index}`,
    origin: "manual",
    createdAt: "2026-09-08T09:00:00.000Z",
    completedAt: "2026-09-09T10:30:00.000Z",
    exercises: Array.from({ length: count }, (__, position) => ({
      exerciseId: `00000000-0000-0000-0000-00000000020${position}`,
      name: `Exercise ${position}`,
      position,
      sets: count,
      reps: count,
      muscles: [{ code: "chest", name: "Chest", role: "primary" as const }],
    })),
  }));
}

const muscleOptions = [
  { code: "biceps", name: "Biceps" },
  { code: "chest", name: "Chest" },
  { code: "quads", name: "Quads" },
];

function renderHistory(count: number) {
  return render(
    <WorkoutHistory
      locale="pl"
      initialFilters={{ muscles: [], equipment: [] }}
      initialPage={{ entries: entries(count), nextCursor: null }}
      muscleOptions={muscleOptions}
    />,
  );
}

test.each([
  [1, "Pokazany 1 trening", "1 ćwiczenie", "1 seria × 1 powtórzenie"],
  [2, "Pokazane 2 treningi", "2 ćwiczenia", "2 serie × 2 powtórzenia"],
  [5, "Pokazanych 5 treningów", "5 ćwiczeń", "5 serii × 5 powtórzeń"],
])("shows the Polish counts for %i", async (count, shown, exercises, prescription) => {
  const user = userEvent.setup();
  renderHistory(count);

  expect(screen.getByText(shown)).toBeTruthy();
  expect(screen.getAllByText(exercises)).toHaveLength(count);
  expect(screen.getAllByText("Wykonano 9 wrz 2026, 10:30")).toHaveLength(count);
  const [first] = within(screen.getByRole("list", { name: "Wykonane treningi" })).getAllByRole("button", {
    name: "Pokaż szczegóły",
  });
  await user.click(first);
  const plan = screen.getByRole("list", { name: "Plan treningu ułożonego ręcznie" });
  expect(within(plan).getAllByText(prescription)).toHaveLength(count);
  expect(within(plan).getAllByText("Klatka piersiowa · główny")).toHaveLength(count);
});

test("shows a Polish filter and a Polish error", async () => {
  const user = userEvent.setup();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(Response.json({ requestId: "request-1" }, { status: 400 }))),
  );
  renderHistory(1);
  const muscles = screen.getByText("Mięśnie (wybrane: 0)").closest("details");
  if (!muscles) throw new Error("Could not find the muscles filter.");
  expect(
    within(muscles)
      .getAllByRole("checkbox")
      .map((checkbox) => checkbox.parentElement?.textContent),
  ).toEqual(["Biceps", "Czworogłowe uda", "Klatka piersiowa"]);

  await user.click(within(muscles).getByRole("checkbox", { name: "Czworogłowe uda" }));

  expect(screen.getByText("Aktywne filtry: Czworogłowe uda")).toBeTruthy();
  expect((await screen.findByRole("alert")).textContent).toContain("Nie udało się pobrać historii. Spróbuj ponownie.");
  expect(screen.getByText("Identyfikator zgłoszenia: request-1")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Wczytaj historię ponownie" })).toBeTruthy();
});
