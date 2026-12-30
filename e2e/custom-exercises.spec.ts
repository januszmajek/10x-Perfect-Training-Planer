import type { Page } from "@playwright/test";
import { expect, signUp, test } from "./fixtures";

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
    await expect(draft(page).getByRole("heading", { level: 3 })).toHaveText([
      "1. Barbell Bench Press",
      "2. Paused Bench Press",
    ]);
  });
});
