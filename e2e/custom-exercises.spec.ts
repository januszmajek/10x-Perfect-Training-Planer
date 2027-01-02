import type { Page } from "@playwright/test";
import { configureAiProviderKey, expect, loadWorkoutFixture, signUp, test } from "./fixtures";

async function waitForHydration(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

async function openPage(page: Page, path: string) {
  await page.goto(path);
  await waitForHydration(page);
}

function dialog(page: Page) {
  return page.getByRole("dialog", { name: "Create exercise" });
}

async function fillAndSave(page: Page, muscle: string) {
  await dialog(page).getByLabel("Equipment").selectOption("machine");
  await dialog(page).getByRole("group", { name: "Primary muscles" }).getByLabel(muscle).check();
  // Only an upper-body muscle shows this choice.
  if (muscle === "Chest") await dialog(page).getByRole("radio", { name: "Push" }).check();
  await dialog(page).getByRole("button", { name: "Save exercise" }).click();
  await expect(dialog(page)).toBeHidden();
}

function draft(page: Page) {
  return page.getByRole("list", { name: "Workout draft exercises" });
}

function catalogueCard(page: Page, name: string) {
  return page
    .getByLabel("Filtered exercise catalogue")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
}

async function saveWorkout(page: Page) {
  await page.getByRole("button", { name: "Save workout" }).click();
  await expect(page).toHaveURL("/dashboard");
  await waitForHydration(page);
}

test("uses a new exercise in a workout, in History, and for recovery, and hides it from other accounts", async ({
  page,
  authenticatedPage,
  browser,
}) => {
  const name = "Donkey Calf Press";
  await openPage(page, "/workouts/new");
  await page.getByRole("searchbox").fill(name);
  await expect(page.getByText("No exercises match these filters")).toBeVisible();
  await page.getByRole("button", { name: "Create exercise" }).last().click();
  await expect(dialog(page).getByLabel("Exercise name")).toHaveValue(name);
  await fillAndSave(page, "Calves");

  await expect(draft(page)).toContainText(name);
  await expect(catalogueCard(page, name)).toContainText("Custom");
  await saveWorkout(page);
  await expect(page.getByRole("list", { name: "Planned workout exercises" })).toContainText(name);

  await page.getByRole("button", { name: "Mark done" }).click();
  await page.getByRole("button", { name: /^Record \d+ exercise/ }).click();
  await page.getByRole("button", { name: "Finish now" }).click();
  await expect(page.getByRole("heading", { name: "No planned workout yet" })).toBeVisible();

  await openPage(page, "/history?muscle=calves");
  const workout = page.getByRole("listitem").filter({ hasText: "Manual workout" });
  await expect(workout).toHaveCount(1);
  await workout.getByRole("button", { name: "Show details" }).click();
  await expect(workout).toContainText(name);

  await openPage(page, "/workouts/new?muscle=calves");
  await expect(catalogueCard(page, name)).toContainText("hours of recovery time remaining");
  // The presets with the same primary muscle recover too.
  const calfRaise = catalogueCard(page, "Standing Calf Raise");
  await expect(calfRaise).toContainText("hours of recovery time remaining");

  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  await signUp(otherPage, authenticatedPage.email.replace("@", "-other@"));
  await openPage(otherPage, "/workouts/new");
  await otherPage.getByRole("searchbox").fill(name);
  await expect(otherPage.getByText("No exercises match these filters")).toBeVisible();
  await otherContext.close();
});

test("creates an exercise in the plan editor and replaces the selected one", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await openPage(page, "/workouts/new");
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  await saveWorkout(page);

  await openPage(page, "/workouts/edit");
  await page.getByRole("button", { name: "Replace Barbell Bench Press" }).click();
  await page.getByRole("button", { name: "Create exercise" }).click();
  await dialog(page).getByLabel("Exercise name").fill("Hammer Strength Press");
  await fillAndSave(page, "Chest");

  await expect(draft(page).getByRole("heading", { level: 3 })).toHaveText(["1. Hammer Strength Press"]);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL("/dashboard");
  const plan = page.getByRole("list", { name: "Planned workout exercises" });
  await expect(plan).toContainText("Hammer Strength Press");
  await expect(plan).not.toContainText("Barbell Bench Press");
});

async function markDone(page: Page) {
  await page.getByRole("button", { name: "Mark done" }).click();
  await page.getByRole("button", { name: /^Record \d+ exercise/ }).click();
  await page.getByRole("button", { name: "Finish now" }).click();
  await expect(page.getByRole("heading", { name: "No planned workout yet" })).toBeVisible();
}

async function createExercise(page: Page, name: string, muscle: string) {
  await page.getByRole("button", { name: "Create exercise" }).first().click();
  await dialog(page).getByLabel("Exercise name").fill(name);
  await fillAndSave(page, muscle);
}

async function deleteExercise(page: Page, name: string, explanation: string) {
  await page.getByRole("button", { name: `Delete ${name}` }).click();
  const confirmation = page.getByRole("dialog", { name: `Delete “${name}”?` });
  await expect(confirmation).toContainText("Saved workouts and history keep it.");
  await expect(confirmation).toContainText(explanation);
  await confirmation.getByRole("button", { name: "Delete exercise" }).click();
  await expect(confirmation).toBeHidden();
  await expect(catalogueCard(page, name)).toHaveCount(0);
}

async function expectInHistory(page: Page, muscle: string, name: string, workouts: number) {
  await openPage(page, `/history?muscle=${muscle}`);
  const entries = page.getByRole("listitem").filter({ hasText: "Manual workout" });
  await expect(entries).toHaveCount(workouts);
  await entries.first().getByRole("button", { name: "Show details" }).click();
  await expect(entries.first()).toContainText(name);
}

test("shows the new name and muscles of an edited exercise in History and for recovery", async ({
  page,
  authenticatedPage,
}) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await openPage(page, "/workouts/new");
  await createExercise(page, "Donkey Calf Press", "Calves");
  await saveWorkout(page);
  await markDone(page);

  await openPage(page, "/workouts/new");
  await page.getByRole("button", { name: "Edit Donkey Calf Press" }).click();
  const editor = page.getByRole("dialog", { name: "Edit exercise" });
  await editor.getByLabel("Exercise name").fill("Leaning Chest Press");
  const primary = editor.getByRole("group", { name: "Primary muscles" });
  await primary.getByLabel("Calves").uncheck();
  await primary.getByLabel("Chest").check();
  await editor.getByRole("radio", { name: "Push" }).check();
  await editor.getByRole("button", { name: "Save exercise" }).click();
  await expect(editor).toBeHidden();

  const recovering = "hours of recovery time remaining";
  await expect(catalogueCard(page, "Leaning Chest Press")).toContainText(recovering);
  await expect(catalogueCard(page, "Barbell Bench Press")).toContainText(recovering);
  await expect(catalogueCard(page, "Standing Calf Raise")).not.toContainText(recovering);
  await expect(catalogueCard(page, "Donkey Calf Press")).toHaveCount(0);

  await expectInHistory(page, "chest", "Leaning Chest Press", 1);
  await expect(page.getByText("Donkey Calf Press")).toHaveCount(0);
});

test("keeps workouts complete when exercises are deleted", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  const name = "Donkey Calf Press";
  await openPage(page, "/workouts/new");
  await createExercise(page, name, "Calves");
  await saveWorkout(page);

  await openPage(page, "/workouts/edit");
  await deleteExercise(page, name, "It stays in this workout, because your saved plan contains it.");
  await expect(draft(page)).toContainText(name);
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL("/dashboard");
  await waitForHydration(page);
  await expect(page.getByRole("list", { name: "Planned workout exercises" })).toContainText(name);
  await markDone(page);
  await expectInHistory(page, "calves", name, 1);

  // The name is free again, and the new exercise is a different one.
  await openPage(page, "/workouts/new");
  await expect(catalogueCard(page, name)).toHaveCount(0);
  await createExercise(page, name, "Calves");
  await expect(draft(page)).toContainText(name);

  await deleteExercise(page, name, "It also goes out of your unsaved workout.");
  await expect(draft(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Create exercise" })).toBeFocused();

  await createExercise(page, name, "Calves");
  await expect(draft(page).getByRole("heading", { level: 3 })).toHaveText([`1. ${name}`]);
  await saveWorkout(page);
  await expect(page.getByRole("list", { name: "Planned workout exercises" })).toContainText(name);
});

test("saves an AI proposal with a custom exercise, marks it done, and keeps the movement choice", async ({
  page,
  authenticatedPage,
}) => {
  const name = "Corner Press";
  await openPage(page, "/workouts/new");
  const createRequest = page.waitForRequest("**/api/exercises/custom");
  await createExercise(page, name, "Chest");
  const { exerciseId } = (await createRequest).postDataJSON() as { exerciseId: string };

  // Each load reads the stored choice from the database.
  const editor = page.getByRole("dialog", { name: "Edit exercise" });
  const openEditor = async () => {
    await openPage(page, "/workouts/new");
    await page.getByRole("button", { name: `Edit ${name}` }).click();
  };
  await openEditor();
  await expect(editor.getByRole("radio", { name: "Push" })).toBeChecked();
  await editor.getByRole("radio", { name: "Neither" }).check();
  await editor.getByRole("button", { name: "Save exercise" }).click();
  await expect(editor).toBeHidden();
  await openEditor();
  await expect(editor.getByRole("radio", { name: "Neither" })).toBeChecked();

  // The stub replaces the whole generation route, so no provider is called. Node tests cover the server selection.
  const ids = [
    exerciseId,
    ...loadWorkoutFixture()
      .slice(0, 4)
      .map(({ id }) => id),
  ];
  await page.route("**/api/workouts/ai/generate", async (route) => {
    await route.fulfill({
      json: {
        proposal: { exercises: ids.map((id) => ({ exerciseId: id, sets: 3, reps: 10 })) },
        metadata: { kind: "cold_start", exerciseCount: ids.length },
        requestId: "e2e-custom-ai-proposal",
      },
    });
  });
  await configureAiProviderKey(authenticatedPage.email);
  await openPage(page, "/workouts/new");
  await page.getByRole("button", { name: "Generate workout" }).click();
  await expect(draft(page)).toContainText(name);
  await saveWorkout(page);
  await expect(page.getByRole("list", { name: "Planned workout exercises" })).toContainText(name);
  await markDone(page);

  await openPage(page, "/history?muscle=chest");
  const workout = page.getByRole("listitem").filter({ hasText: "AI workout" });
  await expect(workout).toHaveCount(1);
  await workout.getByRole("button", { name: "Show details" }).click();
  await expect(workout).toContainText(name);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 720 } });

  test("creates an exercise at 360px with the keyboard and keeps the draft", async ({ page, authenticatedPage }) => {
    expect(authenticatedPage.email).toContain("@example.test");
    await openPage(page, "/workouts/new");
    await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();

    const trigger = page.getByRole("button", { name: "Create exercise" });
    await trigger.press("Enter");
    const nameField = dialog(page).getByLabel("Exercise name");
    await expect(nameField).toBeFocused();
    await expect(dialog(page)).toBeInViewport({ ratio: 0.99 });
    const save = dialog(page).getByRole("button", { name: "Save exercise" });
    await expect(save).toBeInViewport();

    // A preset has this name, so the values stay for a correction.
    await page.keyboard.type("barbell  bench press");
    await page.keyboard.press("Tab");
    await page.keyboard.press("b");
    await expect(dialog(page).getByLabel("Equipment")).toHaveValue("barbell");
    const chest = dialog(page).getByRole("group", { name: "Primary muscles" }).getByLabel("Chest");
    await chest.press("Space");
    await dialog(page).getByRole("radio", { name: "Push" }).press("Space");
    await chest.press("Enter");
    await expect(dialog(page).getByRole("alert")).toContainText("An exercise with this name already exists.");
    await expect(nameField).toHaveValue("barbell  bench press");
    await expect(chest).toBeChecked();
    // The disabled fields lose the focus while the save runs.
    await expect(chest).toBeFocused();

    const lastMuscle = dialog(page).getByRole("group", { name: "Secondary muscles (optional)" }).getByRole("checkbox");
    await lastMuscle.last().scrollIntoViewIfNeeded();
    await expect(lastMuscle.last()).toBeInViewport();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await nameField.fill("Paused Bench Press");
    await nameField.press("Enter");
    await expect(dialog(page)).toBeHidden();
    await expect(trigger).toBeFocused();
    // On a phone, the dock shows the names, and the sheet has the full list.
    const dock = page.getByRole("region", { name: "Line-up" });
    await expect(dock).toContainText("Paused Bench Press");
    await dock.getByRole("button", { name: "Edit line-up" }).press("Enter");
    await expect(draft(page).getByRole("heading", { level: 3 })).toHaveText([
      "1. Barbell Bench Press",
      "2. Paused Bench Press",
    ]);
    await page.keyboard.press("Escape");

    // Both card actions work with the keyboard, and their dialogs stay on the screen.
    const edit = page.getByRole("button", { name: "Edit Paused Bench Press" });
    await edit.press("Enter");
    const editor = page.getByRole("dialog", { name: "Edit exercise" });
    await expect(editor).toBeInViewport({ ratio: 0.99 });
    await expect(editor.getByRole("button", { name: "Save exercise" })).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();
    await expect(edit).toBeFocused();

    const remove = page.getByRole("button", { name: "Delete Paused Bench Press" });
    await remove.press("Enter");
    const confirmation = page.getByRole("dialog", { name: "Delete “Paused Bench Press”?" });
    await expect(confirmation).toBeInViewport({ ratio: 0.99 });
    await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(confirmation).toBeHidden();
    await expect(remove).toBeFocused();
  });
});
