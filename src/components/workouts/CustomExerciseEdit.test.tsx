import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import PlannedWorkoutEditor from "@/components/workouts/PlannedWorkoutEditor";
import WorkoutBuilder from "@/components/workouts/WorkoutBuilder";
import type { CustomExerciseRequest } from "@/lib/custom-exercises";
import type { CurrentPlannedWorkout } from "@/lib/planned-workouts";
import type { RecoveryAwareCatalogueExercise, RecoveryMuscleContext } from "@/lib/recovery-aware-catalogue";
import { DEFAULT_WORKOUT_CATALOGUE_NAVIGATION } from "@/lib/workout-catalogue-navigation";
import { recoveryCatalogueExercises } from "@/test/ui/workout-fixtures";
import { openCatalogue, openDraftRow } from "@/test/ui/planning";

// Tests run outside Astro, so its client router cannot load here.
vi.mock("astro:transitions/client", () => ({ navigate: vi.fn() }));

const CUSTOM_ID = "00000000-0000-0000-0000-000000000009";

const custom: RecoveryAwareCatalogueExercise = {
  id: CUSTOM_ID,
  name: "Hack Squat",
  equipment: "machine",
  movementPattern: null,
  isCustom: true,
  isDeleted: false,
  muscles: [{ code: "quads", name: "Quads", category: "lower_body", role: "primary", recoveryHours: 72 }],
  recovery: { state: "ready", recoveringMuscles: [] },
};

const [benchPress, cableRow, squat] = recoveryCatalogueExercises;
const catalogue = [benchPress, cableRow, custom, squat];

const quadsRecovering: RecoveryMuscleContext = {
  code: "quads",
  name: "Quads",
  recoveringUntil: "2026-09-14T12:00:00.000Z",
  remainingMilliseconds: 72 * 60 * 60 * 1000,
};

interface Request {
  method: string;
  body: CustomExerciseRequest;
}

let requests: Request[];
let answers: ((body: CustomExerciseRequest) => Response | Promise<Response>)[];

const updated =
  (recoveringMuscles: RecoveryMuscleContext[] | null = []) =>
  (body: CustomExerciseRequest) =>
    Response.json({
      exercise: {
        id: body.exerciseId,
        name: body.name,
        equipment: body.equipment,
        movementPattern: body.movementPattern,
        isCustom: true,
        isDeleted: false,
        muscles: body.primaryMuscles.map((code) => ({
          code,
          name: code === "chest" ? "Chest" : "Quads",
          category: "upper_body",
          role: "primary",
          recoveryHours: 48,
        })),
      },
      recoveringMuscles,
    });

const deleted = (body: CustomExerciseRequest) => Response.json({ exerciseId: body.exerciseId });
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
      const body = JSON.parse(init.body as string) as CustomExerciseRequest;
      requests.push({ method: init.method ?? "GET", body });
      const answer = answers.shift() ?? (init.method === "DELETE" ? deleted : updated());
      return new Promise<Response>((resolve, reject) => {
        init.signal?.addEventListener("abort", () => {
          reject(new DOMException("Timed out", "TimeoutError"));
        });
        void Promise.resolve()
          .then(() => answer(body))
          .then(resolve, reject);
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderBuilder() {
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
  openCatalogue();
  return userEvent.setup();
}

function renderPlanEditor(planned: RecoveryAwareCatalogueExercise[]) {
  const plan: CurrentPlannedWorkout = {
    id: "00000000-0000-4000-8000-000000000101",
    revision: 1,
    origin: "manual",
    createdAt: "2026-09-08T09:00:00.000Z",
    exercises: planned.map(({ id, name }, position) => ({ exerciseId: id, name, position, sets: 3, reps: 10 })),
  };
  render(
    <PlannedWorkoutEditor
      locale="en"
      catalogue={catalogue}
      initialPlan={plan}
      initialCatalogueNavigation={DEFAULT_WORKOUT_CATALOGUE_NAVIGATION}
    />,
  );
  openCatalogue();
  return userEvent.setup();
}

type User = ReturnType<typeof userEvent.setup>;

const list = () => within(screen.getByLabelText("Filtered exercise catalogue"));
const listNames = () =>
  list()
    .getAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);
function draftNames() {
  // An empty draft has no list.
  const draft = screen.queryByRole("list", { name: "Workout draft exercises" });
  if (!draft) return [];
  return within(draft)
    .getAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent);
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const editDialog = () => screen.getByRole("dialog", { name: "Edit exercise" });
const deleteDialog = () => screen.getByRole("dialog", { name: "Delete “Hack Squat”?" });
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 0)));

async function saveEdit(user: User) {
  await user.click(within(editDialog()).getByRole("button", { name: "Save exercise" }));
  await settle();
}

async function confirmDelete(user: User) {
  await user.click(within(deleteDialog()).getByRole("button", { name: "Delete exercise" }));
  await settle();
}

async function rename(user: User, name: string) {
  const field = within(editDialog()).getByLabelText("Exercise name");
  await user.clear(field);
  await user.type(field, name);
}

test("offers Edit and Delete only for custom exercises", () => {
  renderBuilder();
  expect(button("Edit Hack Squat")).toBeTruthy();
  expect(button("Delete Hack Squat")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Edit Cable Row" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Delete Cable Row" })).toBeNull();
});

test("edits an exercise in the list, the draft, and the recovery state of every card", async () => {
  const user = renderBuilder();
  await user.click(button("Add Hack Squat"));
  await user.click(button("Edit Hack Squat"));
  const primary = within(within(editDialog()).getByRole("group", { name: "Primary muscles" }));
  expect(within(editDialog()).getByLabelText<HTMLInputElement>("Exercise name").value).toBe("Hack Squat");
  expect(within(editDialog()).getByLabelText<HTMLSelectElement>("Equipment").value).toBe("machine");
  expect(primary.getByRole<HTMLInputElement>("checkbox", { name: "Quads" }).checked).toBe(true);

  await rename(user, "Zercher Squat");
  answers.push(updated([quadsRecovering]));
  await saveEdit(user);

  expect(requests).toEqual([
    {
      method: "PUT",
      body: {
        version: 2,
        exerciseId: CUSTOM_ID,
        name: "Zercher Squat",
        equipment: "machine",
        primaryMuscles: ["quads"],
        secondaryMuscles: [],
        movementPattern: null,
      },
    },
  ]);
  expect(screen.queryByRole("dialog", { name: /^(Edit exercise|Delete )/u })).toBeNull();
  expect(listNames()).toEqual(["Barbell Bench Press", "Cable Row", "Bodyweight Squat", "Zercher Squat"]);
  expect(draftNames()).toEqual(["Zercher Squat"]);
  // The preset with the same muscle recovers now, and the chest does not any more.
  expect(list().getAllByText("72 hours of recovery time remaining")).toHaveLength(2);
  expect(list().queryByText("48 hours of recovery time remaining")).toBeNull();
  expect(document.activeElement).toBe(button("Edit Zercher Squat"));
});

test("changes only the edited card when the server sends no recovery list", async () => {
  const user = renderBuilder();
  await user.click(button("Edit Hack Squat"));
  const primary = within(within(editDialog()).getByRole("group", { name: "Primary muscles" }));
  await user.click(primary.getByRole("checkbox", { name: "Chest" }));
  await user.click(within(editDialog()).getByRole("radio", { name: "Push" }));
  answers.push(updated(null));
  await saveEdit(user);

  // The chest was already recovering on the preset card, so the edited card recovers too.
  expect(list().getAllByText("48 hours of recovery time remaining")).toHaveLength(2);
});

const movementRadios = () =>
  within(within(editDialog()).getByRole("group", { name: "Movement" })).getAllByRole<HTMLInputElement>("radio");
const checkedMovements = () => movementRadios().map((radio) => radio.checked);

test("asks for a choice when an upper-body exercise has no stored movement", async () => {
  const user = renderBuilder();
  await user.click(button("Edit Hack Squat"));
  const primary = within(within(editDialog()).getByRole("group", { name: "Primary muscles" }));
  await user.click(primary.getByRole("checkbox", { name: "Chest" }));
  expect(checkedMovements()).toEqual([false, false, false]);
  await saveEdit(user);

  expect(within(editDialog()).getByRole("alert").textContent).toContain("Choose the movement");
  expect(document.activeElement).toBe(movementRadios()[0]);
  expect(requests).toEqual([]);
});

test("shows the stored movement, and sends null after the last upper-body muscle is removed", async () => {
  const user = renderBuilder();
  await user.click(button("Edit Hack Squat"));
  const primary = () => within(within(editDialog()).getByRole("group", { name: "Primary muscles" }));
  await user.click(primary().getByRole("checkbox", { name: "Chest" }));
  await user.click(within(editDialog()).getByRole("radio", { name: "Pull" }));
  await saveEdit(user);

  await user.click(button("Edit Hack Squat"));
  expect(checkedMovements()).toEqual([false, true, false]);
  await user.click(primary().getByRole("checkbox", { name: "Chest" }));
  expect(within(editDialog()).queryByRole("group", { name: "Movement" })).toBeNull();
  await saveEdit(user);

  expect(requests.map(({ body }) => body.movementPattern)).toEqual(["pull", null]);
});

test("keeps the values and the focus after a failed edit, and a retry succeeds", async () => {
  const user = renderBuilder();
  await user.click(button("Edit Hack Squat"));
  await rename(user, "Cable Row");
  answers.push(rejected("name_taken", 409), rejected("not_found", 404), lost);
  await saveEdit(user);
  expect(within(editDialog()).getByRole("alert").textContent).toContain("already exists");
  expect(document.activeElement).toBe(within(editDialog()).getByRole("button", { name: "Save exercise" }));
  await saveEdit(user);
  expect(within(editDialog()).getByRole("alert").textContent).toContain("no longer exists");
  await rename(user, "Pause Squat");
  await saveEdit(user);
  expect(within(editDialog()).getByRole("alert").textContent).toContain("try again");
  await saveEdit(user);

  expect(screen.queryByRole("dialog", { name: /^(Edit exercise|Delete )/u })).toBeNull();
  expect(listNames()).toContain("Pause Squat");
});

test("takes a deleted exercise out of the list and out of the unsaved workout", async () => {
  const user = renderBuilder();
  await user.click(button("Add Hack Squat"));
  await user.click(button("Add Cable Row"));
  await user.click(button("Delete Hack Squat"));
  expect(deleteDialog().textContent).toContain("Saved workouts and history keep it.");
  expect(deleteDialog().textContent).toContain("It also goes out of your unsaved workout.");
  await confirmDelete(user);

  expect(requests).toEqual([{ method: "DELETE", body: { version: 1, exerciseId: CUSTOM_ID } }]);
  expect(listNames()).not.toContain("Hack Squat");
  expect(screen.getByText("3 of 3 exercises shown")).toBeTruthy();
  expect(screen.queryByRole("checkbox", { name: "Machine" })).toBeNull();
  expect(draftNames()).toEqual(["Cable Row"]);
  expect(button("Save workout").disabled).toBe(false);
  expect(document.activeElement).toBe(button("Create exercise"));
});

test("keeps replace mode on the same exercise when an earlier one is deleted", async () => {
  const user = renderBuilder();
  await user.click(button("Add Hack Squat"));
  await user.click(button("Add Cable Row"));
  openDraftRow("Cable Row");
  await user.click(button("Replace Cable Row"));
  await user.click(button("Delete Hack Squat"));
  await confirmDelete(user);

  expect(screen.getByRole("dialog", { name: "Instead of Cable Row" })).toBeTruthy();
  await user.click(button("Replace Bodyweight Squat"));
  expect(draftNames()).toEqual(["Bodyweight Squat"]);
});

test("ends replace mode when its target is deleted", async () => {
  const user = renderBuilder();
  await user.click(button("Add Hack Squat"));
  openDraftRow("Hack Squat");
  await user.click(button("Replace Hack Squat"));
  await user.click(button("Delete Hack Squat"));
  await confirmDelete(user);

  expect(screen.queryByText(/Instead of/)).toBeNull();
  expect(screen.getByRole("dialog", { name: "Add exercise" })).toBeTruthy();
  expect(draftNames()).toEqual([]);
});

test("keeps the delete dialog open after a failure and accepts an exercise that is already gone", async () => {
  const user = renderBuilder();
  await user.click(button("Delete Hack Squat"));
  answers.push(rejected("persistence_failed", 500), lost, rejected("not_found", 404));
  await confirmDelete(user);
  expect(within(deleteDialog()).getByRole("alert").textContent).toContain("Try again");
  expect(document.activeElement).toBe(within(deleteDialog()).getByRole("button", { name: "Delete exercise" }));
  await confirmDelete(user);
  await confirmDelete(user);

  expect(screen.queryByRole("dialog", { name: /^(Edit exercise|Delete )/u })).toBeNull();
  expect(listNames()).not.toContain("Hack Squat");
});

test("locks the delete dialog while it waits, and unlocks it when the server never answers", async () => {
  const timeout = new AbortController();
  const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
  const user = renderBuilder();
  await user.click(button("Delete Hack Squat"));
  answers.push(() => Promise.race<Response>([]));
  await confirmDelete(user);
  const cancel = () => within(deleteDialog()).getByRole<HTMLButtonElement>("button", { name: "Cancel" });
  expect(cancel().disabled).toBe(true);
  await user.keyboard("{Escape}");
  expect(deleteDialog()).toBeTruthy();

  await act(async () => {
    timeout.abort();
    await new Promise((done) => setTimeout(done, 0));
  });
  timeoutSpy.mockRestore();
  expect(cancel().disabled).toBe(false);
  await user.click(cancel());
  expect(document.activeElement).toBe(button("Delete Hack Squat"));
});

test("sends a new ID for the name of a deleted exercise and does not call it possibly saved", async () => {
  const user = renderBuilder();
  const create = async () => {
    await user.click(button("Create exercise"));
    const dialog = screen.getByRole("dialog", { name: "Create exercise" });
    await user.type(within(dialog).getByLabelText("Exercise name"), "hack squat");
    await user.selectOptions(within(dialog).getByLabelText("Equipment"), "machine");
    const primary = within(within(dialog).getByRole("group", { name: "Primary muscles" }));
    await user.click(primary.getByRole("checkbox", { name: "Quads" }));
    await user.click(within(dialog).getByRole("button", { name: "Save exercise" }));
    await settle();
  };
  answers.push(lost, deleted, rejected("name_taken", 409));
  await create();
  await user.click(
    within(screen.getByRole("dialog", { name: "Create exercise" })).getByRole("button", { name: "Cancel" }),
  );
  await user.click(button("Delete Hack Squat"));
  await confirmDelete(user);
  await create();

  expect(requests[2].body.exerciseId).not.toBe(requests[0].body.exerciseId);
  expect(screen.getByRole("dialog", { name: "Create exercise" }).textContent).toContain("already exists");
  expect(screen.getByRole("dialog", { name: "Create exercise" }).textContent).not.toContain("possibly saved");
});

test("keeps a deleted exercise in the editor of the saved plan that contains it", async () => {
  const user = renderPlanEditor([custom, cableRow]);
  await user.click(button("Delete Hack Squat"));
  expect(deleteDialog().textContent).toContain("It stays in this workout, because your saved plan contains it.");
  await confirmDelete(user);

  expect(draftNames()).toEqual(["Hack Squat", "Cable Row"]);
  expect(listNames()).not.toContain("Hack Squat");
  expect(screen.getByText("3 of 3 exercises shown")).toBeTruthy();
  openDraftRow("Hack Squat");
  await user.click(button("Move Hack Squat down"));
  expect(button("Save changes").disabled).toBe(false);
});

test("closes the conflict dialog and names a deleted exercise when the overwrite is rejected", async () => {
  const user = renderPlanEditor([custom, cableRow]);
  const latestPlan: CurrentPlannedWorkout = {
    id: "00000000-0000-4000-8000-000000000101",
    revision: 2,
    origin: "manual",
    createdAt: "2026-09-08T09:00:00.000Z",
    exercises: [{ exerciseId: cableRow.id, name: cableRow.name, position: 0, sets: 3, reps: 10 }],
  };
  const planAnswers = [
    rejected("stale_plan", 409)(),
    Response.json({ currentPlan: latestPlan }),
    rejected("validation_failed", 400)(),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(planAnswers.shift())),
  );

  openDraftRow("Hack Squat");
  await user.click(button("Move Hack Squat down"));
  await user.click(button("Save changes"));
  const overwrite = await screen.findByRole("button", { name: "Overwrite with my changes" });
  await user.click(overwrite);

  expect(overwrite.closest("dialog")?.open).toBe(false);
  expect(screen.getByRole("alert").textContent).toContain("If an exercise was deleted elsewhere");
  expect(draftNames()).toEqual(["Cable Row", "Hack Squat"]);
});

test("takes a deleted exercise that is not in the saved plan out of the plan editor draft", async () => {
  const user = renderPlanEditor([cableRow]);
  await user.click(button("Add Hack Squat"));
  await user.click(button("Delete Hack Squat"));
  expect(deleteDialog().textContent).toContain("It also goes out of your unsaved workout.");
  await confirmDelete(user);

  expect(draftNames()).toEqual(["Cable Row"]);
});
