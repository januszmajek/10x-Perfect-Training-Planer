import { fireEvent, act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import WorkoutBuilder from "@/components/workouts/WorkoutBuilder";
import type { CustomExerciseRequest } from "@/lib/custom-exercises";
import type { RecoveryAwareCatalogueExercise } from "@/lib/recovery-aware-catalogue";
import { DEFAULT_WORKOUT_CATALOGUE_NAVIGATION } from "@/lib/workout-catalogue-navigation";
import { recoveryCatalogueExercises } from "@/test/ui/workout-fixtures";

// Tests run outside Astro, so its client router cannot load here.
vi.mock("astro:transitions/client", () => ({ navigate: vi.fn() }));

let requests: CustomExerciseRequest[];
let answers: ((request: CustomExerciseRequest) => Response | Promise<Response>)[];

const created = (request: CustomExerciseRequest) =>
  Response.json(
    {
      exercise: {
        id: request.exerciseId,
        name: request.name,
        equipment: request.equipment,
        movementPattern: request.movementPattern,
        isCustom: true,
        isDeleted: false,
        muscles: request.primaryMuscles.map((code) => ({
          code,
          name: code === "chest" ? "Chest" : "Quads",
          category: "upper_body",
          role: "primary",
          recoveryHours: 48,
        })),
      },
    },
    { status: 201 },
  );

const rejected = (code: string, status: number) => () => Response.json({ code, requestId: "request-1" }, { status });

const lost = () => {
  throw new TypeError("Failed to fetch");
};

beforeEach(() => {
  requests = [];
  answers = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((path: string, init: RequestInit) => {
      expect(path).toBe("/api/exercises/custom");
      const request = JSON.parse(init.body as string) as CustomExerciseRequest;
      requests.push(request);
      const answer = answers.shift() ?? created;
      return new Promise<Response>((resolve, reject) => {
        init.signal?.addEventListener("abort", () => {
          reject(new DOMException("Timed out", "TimeoutError"));
        });
        void Promise.resolve(answer(request)).then(resolve, reject);
      });
    }),
  );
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
});

function renderBuilder(catalogue: RecoveryAwareCatalogueExercise[] = recoveryCatalogueExercises) {
  render(
    <WorkoutBuilder
      locale="en"
      catalogue={catalogue}
      credentialConfigured={false}
      initialCatalogueNavigation={DEFAULT_WORKOUT_CATALOGUE_NAVIGATION}
      initialCurrentPlan={null}
      initialPreferences={{}}
    />,
  );
  return userEvent.setup();
}

type User = ReturnType<typeof userEvent.setup>;

const dialog = () => screen.getByRole("dialog", { name: "Create exercise" });
const openButton = () => screen.getByRole("button", { name: "Create exercise" });
const draftNames = () =>
  within(screen.getByRole("list", { name: "Workout draft exercises" }))
    .getAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);
const primary = () => within(within(dialog()).getByRole("group", { name: "Primary muscles" }));
const secondary = () => within(within(dialog()).getByRole("group", { name: "Secondary muscles (optional)" }));

const movement = (name: string) =>
  within(within(dialog()).getByRole("group", { name: "Movement" })).getByRole<HTMLInputElement>("radio", { name });

async function save(user: User) {
  await user.click(within(dialog()).getByRole("button", { name: "Save exercise" }));
  await act(() => new Promise((done) => setTimeout(done, 0)));
}

async function fillAndSave(user: User, name: string) {
  await user.type(within(dialog()).getByLabelText("Exercise name"), name);
  await user.selectOptions(within(dialog()).getByLabelText("Equipment"), "machine");
  await user.click(primary().getByRole("checkbox", { name: "Chest" }));
  await user.click(movement("Push"));
  await save(user);
}

test("adds the new exercise to the list in name order and to the workout", async () => {
  const user = renderBuilder();
  await user.click(openButton());
  await fillAndSave(user, "  Cable   Press ");

  expect(requests).toEqual([
    {
      version: 2,
      exerciseId: requests[0].exerciseId,
      name: "Cable Press",
      equipment: "machine",
      primaryMuscles: ["chest"],
      secondaryMuscles: [],
      movementPattern: "push",
    },
  ]);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(draftNames()).toEqual(["1. Cable Press"]);
  expect(document.activeElement).toBe(openButton());
  const catalogue = within(screen.getByLabelText("Filtered exercise catalogue"));
  expect(catalogue.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
    "Barbell Bench Press",
    "Cable Press",
    "Cable Row",
    "Bodyweight Squat",
  ]);
  expect(catalogue.getByText("Custom")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Like Cable Press" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Don't recommend Cable Press" })).toBeTruthy();
  // The catalogue already knows that the chest is recovering.
  expect(catalogue.getAllByText("48 hours of recovery time remaining")).toHaveLength(2);
  expect(screen.getByRole("button", { name: "Save workout" }).disabled).toBe(false);
});

test("does not offer a primary muscle as secondary and explains missing values", async () => {
  const user = renderBuilder();
  await user.click(openButton());
  await save(user);
  expect(within(dialog()).getByRole("alert").textContent).toContain("Enter a name");

  await user.click(secondary().getByRole("checkbox", { name: "Chest" }));
  await user.click(primary().getByRole("checkbox", { name: "Chest" }));
  const chest = secondary().getByRole<HTMLInputElement>("checkbox", { name: "Chest" });
  expect([chest.checked, chest.disabled]).toEqual([false, true]);
  expect(requests).toEqual([]);
});

test("asks for the movement only for an upper-body exercise", async () => {
  const user = renderBuilder();
  await user.click(openButton());
  await user.type(within(dialog()).getByLabelText("Exercise name"), "Sled Push");
  await user.selectOptions(within(dialog()).getByLabelText("Equipment"), "machine");
  const group = () => within(dialog()).queryByRole("group", { name: "Movement" });
  expect(group()).toBeNull();

  await user.click(primary().getByRole("checkbox", { name: "Chest" }));
  expect(["Push", "Pull", "Neither"].map((name) => movement(name).checked)).toEqual([false, false, false]);
  await save(user);
  expect(within(dialog()).getByRole("alert").textContent).toContain("Choose the movement");
  expect(document.activeElement).toBe(movement("Push"));
  expect(requests).toEqual([]);

  // The choice stays while the group is hidden, but the request does not send it.
  await user.click(movement("Pull"));
  await user.click(primary().getByRole("checkbox", { name: "Chest" }));
  expect(group()).toBeNull();
  answers.push(rejected("persistence_failed", 500));
  await user.click(primary().getByRole("checkbox", { name: "Quads" }));
  await save(user);
  expect(requests[0]).toMatchObject({ primaryMuscles: ["quads"], movementPattern: null });

  await user.click(primary().getByRole("checkbox", { name: "Chest" }));
  expect(movement("Pull").checked).toBe(true);
});

test("sends a new ID after the movement changes", async () => {
  const user = renderBuilder();
  await user.click(openButton());
  answers.push(lost, lost);
  await fillAndSave(user, "Hack Press");
  await user.click(movement("Neither"));
  await save(user);

  expect(requests.map((request) => request.movementPattern)).toEqual(["push", "neither"]);
  expect(requests[1].exerciseId).not.toBe(requests[0].exerciseId);
});

test("replaces the selected exercise in replace mode", async () => {
  const user = renderBuilder();
  await user.click(screen.getByRole("button", { name: "Add Cable Row" }));
  await user.click(screen.getByRole("button", { name: "Replace Cable Row" }));
  await user.click(openButton());
  await fillAndSave(user, "Machine Row");

  expect(draftNames()).toEqual(["1. Machine Row"]);
});

test("only adds to the list when the workout already has 20 exercises", async () => {
  const many = Array.from({ length: 20 }, (_, index) => ({
    // The dialog takes its muscle groups from the catalogue, so this needs one with a chest tag.
    ...recoveryCatalogueExercises[0],
    id: `00000000-0000-0000-0000-${String(index + 100).padStart(12, "0")}`,
    name: `Row ${String(index + 10)}`,
  }));
  const user = renderBuilder(many);
  // This only fills the workout. A full user click and a role query for each exercise take most of the CI time limit.
  for (const { name } of many) fireEvent.click(screen.getByLabelText(`Add ${name}`));
  expect(draftNames()).toHaveLength(20);
  await user.click(openButton());
  await fillAndSave(user, "One More");

  expect(draftNames()).toHaveLength(20);
  expect(screen.getByRole("alert").textContent).toContain("“One More” was only added to the exercise list");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add One More" }).disabled).toBe(true);
}, 20_000);

test("keeps the values and the draft when the name is taken", async () => {
  const user = renderBuilder();
  await user.click(screen.getByRole("button", { name: "Add Cable Row" }));
  await user.click(openButton());
  answers.push(rejected("name_taken", 409));
  await fillAndSave(user, "barbell  bench press");

  expect(within(dialog()).getByRole("alert").textContent).toContain("An exercise with this name already exists.");
  expect(within(dialog()).getByLabelText<HTMLInputElement>("Exercise name").value).toBe("barbell  bench press");
  expect(primary().getByRole<HTMLInputElement>("checkbox", { name: "Chest" }).checked).toBe(true);
  expect(draftNames()).toEqual(["1. Cable Row"]);
  expect(document.activeElement).toBe(within(dialog()).getByRole("button", { name: "Save exercise" }));
});

test("sends the same ID on a retry and a new ID after a value changes", async () => {
  const user = renderBuilder();
  await user.click(openButton());
  answers.push(lost, () => new Response("<html>", { status: 502 }), rejected("persistence_failed", 500), lost);
  await fillAndSave(user, "Hack Squat");
  expect(within(dialog()).getByRole("alert").textContent).toContain("try again");
  await save(user);
  // Closing and opening the dialog must not lose the ID of the attempt.
  await user.click(within(dialog()).getByRole("button", { name: "Cancel" }));
  await user.click(openButton());
  await fillAndSave(user, "Hack Squat");
  await user.click(primary().getByRole("checkbox", { name: "Quads" }));
  await save(user);
  await save(user);

  const ids = requests.map(({ exerciseId }) => exerciseId);
  expect(ids).toHaveLength(5);
  expect(new Set(ids.slice(0, 3)).size).toBe(1);
  expect(ids[3]).not.toBe(ids[0]);
  expect(ids[4]).toBe(ids[3]);
  expect(draftNames()).toEqual(["1. Hack Squat"]);
});

test("unlocks the dialog and keeps the values when the server never answers", async () => {
  const timeout = new AbortController();
  const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
  const user = renderBuilder();
  await user.click(openButton());
  answers.push(() => Promise.race<Response>([]));
  await fillAndSave(user, "Hack Squat");
  const cancel = () => within(dialog()).getByRole<HTMLButtonElement>("button", { name: "Cancel" });
  expect(cancel().disabled).toBe(true);

  await act(async () => {
    timeout.abort();
    await new Promise((done) => setTimeout(done, 0));
  });
  timeoutSpy.mockRestore();
  expect(cancel().disabled).toBe(false);
  expect(within(dialog()).getByRole("alert").textContent).toContain("try again");

  await save(user);
  expect(requests[1].exerciseId).toBe(requests[0].exerciseId);
  expect(draftNames()).toEqual(["1. Hack Squat"]);
});

test("says that an earlier attempt was possibly saved when its answer was lost", async () => {
  const user = renderBuilder();
  await user.click(openButton());
  answers.push(lost, rejected("name_taken", 409));
  await fillAndSave(user, "Hack Squat");
  await user.click(primary().getByRole("checkbox", { name: "Quads" }));
  await save(user);

  expect(within(dialog()).getByRole("alert").textContent).toContain("was possibly saved");
});

test("keeps the ID of an unanswered attempt when another exercise is created", async () => {
  const user = renderBuilder();
  await user.click(openButton());
  answers.push(lost);
  await fillAndSave(user, "Hack Squat");
  await user.click(within(dialog()).getByRole("button", { name: "Cancel" }));
  await user.click(openButton());
  await fillAndSave(user, "Pendulum Squat");
  await user.click(openButton());
  await fillAndSave(user, "Hack Squat");

  expect(requests[1].exerciseId).not.toBe(requests[0].exerciseId);
  expect(requests[2].exerciseId).toBe(requests[0].exerciseId);
  expect(draftNames()).toEqual(["1. Pendulum Squat", "2. Hack Squat"]);
});

test("does not say that an attempt was possibly saved when its own retry finds the name taken", async () => {
  const user = renderBuilder();
  await user.click(openButton());
  answers.push(lost, rejected("name_taken", 409));
  await fillAndSave(user, "Barbell Bench Press");
  await save(user);

  expect(requests[1].exerciseId).toBe(requests[0].exerciseId);
  expect(within(dialog()).getByRole("alert").textContent).toContain("already exists");
});

test("sends a new ID for the same values after a successful create", async () => {
  const user = renderBuilder();
  await user.click(openButton());
  await fillAndSave(user, "Hack Squat");
  await user.click(openButton());
  answers.push(rejected("name_taken", 409));
  await fillAndSave(user, "Hack Squat");

  expect(requests[1].exerciseId).not.toBe(requests[0].exerciseId);
  expect(within(dialog()).getByRole("alert").textContent).toContain("already exists");
  expect(draftNames()).toEqual(["1. Hack Squat"]);
});

test("offers to create the searched name when no exercise matches", async () => {
  const user = renderBuilder();
  await user.type(screen.getByRole("searchbox"), "Sled Push");
  const catalogue = screen.getByText("No exercises match these filters").parentElement;
  if (!catalogue) throw new Error("Missing empty state");
  await user.click(within(catalogue).getByRole("button", { name: "Create exercise" }));
  expect(within(dialog()).getByLabelText<HTMLInputElement>("Exercise name").value).toBe("Sled Push");

  await user.selectOptions(within(dialog()).getByLabelText("Equipment"), "machine");
  await user.click(primary().getByRole("checkbox", { name: "Quads" }));
  await save(user);

  // The button of the empty state is gone, so the other button gets the focus.
  expect(document.activeElement).toBe(openButton());
  expect(draftNames()).toEqual(["1. Sled Push"]);
});
