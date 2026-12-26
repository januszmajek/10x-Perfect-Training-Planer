import { configureAiProviderKey, expect, loadWorkoutFixture, test } from "./fixtures";

async function waitForHydration(page: import("@playwright/test").Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

async function expectDashboardToast(page: import("@playwright/test").Page, message: string) {
  await expect(page.getByText(message, { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL("/dashboard");
}

async function completePlannedWorkout(page: import("@playwright/test").Page) {
  await waitForHydration(page);
  await page.clock.install();
  await page.getByRole("button", { name: "Mark done" }).click();
  await expect(page.getByText("Workout will be marked done in five seconds.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeFocused();
  // Skip the real wait for the end of the Undo period.
  await page.clock.fastForward(5_000);
  await expectDashboardToast(page, "Your workout was marked done and moved to completed history.");
}

async function expectHistoryPrescription(
  page: import("@playwright/test").Page,
  origin: "Manual" | "AI",
  exercise: string,
) {
  await page.getByRole("link", { name: "History", exact: true }).click();
  await expect(page).toHaveURL("/history");
  await waitForHydration(page);
  const card = page
    .getByRole("listitem")
    .filter({ hasText: `${origin} workout` })
    .first();
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Show details" }).click();
  await expect(card.getByText(exercise, { exact: false })).toBeVisible();
}

test("persists a manual workout through edit, completion, and History", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await page.goto("/workouts/new");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  await expect(page.getByRole("list", { name: "Workout draft exercises" })).toContainText("Barbell Bench Press");
  await page.getByRole("button", { name: "Save workout" }).click();
  await expectDashboardToast(page, "Your manual workout was saved successfully.");
  await waitForHydration(page);

  await page.getByRole("link", { name: "Edit workout" }).click();
  await expect(page).toHaveURL("/workouts/edit");
  await waitForHydration(page);
  await page.getByLabel("Sets").fill("4");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expectDashboardToast(page, "Your planned workout was updated successfully.");
  await waitForHydration(page);
  await expect(page.getByText("4 sets × 10 reps")).toBeVisible();

  await completePlannedWorkout(page);
  await expectHistoryPrescription(page, "Manual", "Barbell Bench Press");
  await expect(page.getByText("4 sets × 10 reps")).toBeVisible();
});

test("persists a routed AI proposal through edit, completion, and History", async ({ page, authenticatedPage }) => {
  const exercises = loadWorkoutFixture();
  await configureAiProviderKey(authenticatedPage.email);
  await page.route("**/api/workouts/ai/generate", async (route) => {
    await route.fulfill({
      json: {
        proposal: { exercises: exercises.map(({ id }) => ({ exerciseId: id, sets: 3, reps: 10 })) },
        metadata: { kind: "cold_start", exerciseCount: exercises.length },
        requestId: "e2e-routed-ai-proposal",
      },
    });
  });
  await page.goto("/workouts/new");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Generate workout" }).click();
  await expect(page.getByRole("list", { name: "Workout draft exercises" })).toContainText(exercises[0].name);
  await page.getByLabel("Sets").first().fill("4");
  await page.getByRole("button", { name: "Save workout" }).click();
  await expectDashboardToast(page, "Your AI-generated workout was saved successfully.");
  await waitForHydration(page);

  await page.getByRole("link", { name: "Edit workout" }).click();
  await expect(page).toHaveURL("/workouts/edit");
  await waitForHydration(page);
  await page.getByLabel("Reps").first().fill("12");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expectDashboardToast(page, "Your planned workout was updated successfully.");
  await completePlannedWorkout(page);
  await expectHistoryPrescription(page, "AI", exercises[0].name);
  await expect(page.getByText("4 sets × 12 reps")).toBeVisible();
});

test("closing the Undo message completes the workout at once and only once", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await page.goto("/workouts/new");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  await page.getByRole("button", { name: "Save workout" }).click();
  await expectDashboardToast(page, "Your manual workout was saved successfully.");
  await waitForHydration(page);

  let completions = 0;
  page.on("request", (request) => {
    if (request.method() === "PATCH") completions += 1;
  });
  await page.clock.install();
  await page.getByRole("button", { name: "Mark done" }).click();
  const undoToast = page.locator(".completion-action-toast");
  await expect(undoToast.getByRole("button", { name: "Undo" })).toBeFocused();
  expect(completions).toBe(0);
  // Stop the clock, so the five seconds cannot end by themselves.
  await page.clock.pauseAt(Date.now() + 1_000);
  const completed = page.waitForRequest((request) => request.method() === "PATCH");
  await undoToast.getByRole("button", { name: "Close toast" }).press("Enter");
  await completed;
  await page.clock.resume();

  await expectDashboardToast(page, "Your workout was marked done and moved to completed history.");
  await expect(page.getByRole("heading", { name: "No planned workout yet" })).toBeVisible();
  expect(completions).toBe(1);
});

async function planWorkoutAndMarkDone(page: import("@playwright/test").Page) {
  await page.goto("/workouts/new");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  await page.getByRole("button", { name: "Save workout" }).click();
  await expectDashboardToast(page, "Your manual workout was saved successfully.");
  await waitForHydration(page);

  const completions: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") completions.push(request.url());
  });
  await page.getByRole("button", { name: "Mark done" }).click();
  await expect(page.getByRole("button", { name: "Undo" })).toBeFocused();
  expect(completions).toHaveLength(0);
  return completions;
}

const COMPLETED_MESSAGE = "Your workout was marked done and moved to completed history.";

test("Finish now completes the workout without the wait, and only once", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  const completions = await planWorkoutAndMarkDone(page);
  await page.getByRole("button", { name: "Finish now" }).click();
  await expectDashboardToast(page, COMPLETED_MESSAGE);
  await expect(page.getByRole("heading", { name: "No planned workout yet" })).toBeVisible();
  expect(completions).toHaveLength(1);
});

test("a link during the Undo time completes the workout and stays on the page of the user", async ({
  page,
  authenticatedPage,
}) => {
  expect(authenticatedPage.email).toContain("@example.test");
  const completions = await planWorkoutAndMarkDone(page);
  await page.getByRole("link", { name: "History", exact: true }).click();
  await expect(page).toHaveURL("/history");
  await expect(page.getByText(COMPLETED_MESSAGE, { exact: true })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Manual workout" })).toHaveCount(1);
  // The dashboard does not repeat the message.
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No planned workout yet" })).toBeVisible();
  await waitForHydration(page);
  await expect(page.getByText(COMPLETED_MESSAGE, { exact: true })).toHaveCount(0);
  expect(completions).toHaveLength(1);
});

test("a reload during the Undo time completes the workout and shows the result", async ({
  page,
  authenticatedPage,
}) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await planWorkoutAndMarkDone(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: "No planned workout yet" })).toBeVisible();
  await expectDashboardToast(page, COMPLETED_MESSAGE);
});

test("discards an unsaved create draft on navigation", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await page.goto("/workouts/new");
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await page.getByRole("link", { name: "Workout", exact: true }).click();
  await expect(page.getByText("Your draft is empty")).toBeVisible();
});
