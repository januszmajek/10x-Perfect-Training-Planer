import { configureAiProviderKey, expect, loadWorkoutFixture, test } from "./fixtures";

async function waitForHydration(page: import("@playwright/test").Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

async function expectDashboardToast(page: import("@playwright/test").Page, message: string) {
  await expect(page.getByText(message, { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL("/dashboard");
  // The toast shows once, and no toast of the previous page comes back.
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(1);
}

async function saveManualWorkout(page: import("@playwright/test").Page) {
  await page.goto("/workouts/new");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  await page.getByRole("button", { name: "Save workout" }).click();
  await expectDashboardToast(page, "Your manual workout was saved successfully.");
  await waitForHydration(page);
}

/** Only a full page load gives the document a new start time. */
async function markDocument(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    sessionStorage.setItem("documentStart", String(performance.timeOrigin));
  });
}

async function expectSameDocument(page: import("@playwright/test").Page) {
  expect(await page.evaluate(() => sessionStorage.getItem("documentStart") === String(performance.timeOrigin))).toBe(
    true,
  );
}

/** Holds the dashboard page back until the returned function is called. */
async function holdDashboard(page: import("@playwright/test").Page) {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/dashboard", async (route) => {
    await released;
    await route.continue();
  });
  return release;
}

function countRequests(page: import("@playwright/test").Page, method: string) {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.method() === method && request.url().includes("/api/workouts/")) requests.push(request.url());
  });
  return requests;
}

async function completePlannedWorkout(page: import("@playwright/test").Page) {
  await waitForHydration(page);
  await page.clock.install();
  await page.getByRole("button", { name: "Mark done" }).click();
  await page.getByRole("button", { name: /^Record \d+ exercise/ }).click();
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
  await page.getByRole("button", { name: /^Record \d+ exercise/ }).click();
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
  await page.getByRole("button", { name: /^Record \d+ exercise/ }).click();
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

test("saves once on a double tap, opens the dashboard without a reload, and Back shows an empty draft", async ({
  page,
  authenticatedPage,
}) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await page.goto("/workouts/new");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  // A search changes the history entry of this page. Back must still work after that.
  await page.getByRole("searchbox").fill("bench");
  await expect(page).toHaveURL(/search=bench/u);
  await markDocument(page);
  const saves = countRequests(page, "POST");
  const releaseDashboard = await holdDashboard(page);

  const saved = page.waitForResponse("**/api/workouts/manual");
  await page.getByRole("button", { name: "Save workout" }).click();
  await saved;
  const savingButton = page.getByRole("button", { name: "Saving…" });
  await expect(savingButton).toBeDisabled();
  await savingButton.click({ force: true });
  await expect(savingButton).toBeDisabled();
  releaseDashboard();

  await expectDashboardToast(page, "Your manual workout was saved successfully.");
  await expectSameDocument(page);
  expect(saves).toHaveLength(1);

  await page.goBack();
  await expect(page).toHaveURL(/\/workouts\/new/u);
  await expect(page.getByText("Your draft is empty")).toBeVisible();
  // The toast belongs to the dashboard, so it does not come back on the page behind it.
  await waitForHydration(page);
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
});

test("deletes once on a double tap and shows the empty dashboard without a reload", async ({
  page,
  authenticatedPage,
}) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await saveManualWorkout(page);
  await markDocument(page);
  const deletes = countRequests(page, "DELETE");
  const releaseDashboard = await holdDashboard(page);

  await page.getByRole("button", { name: "Delete workout" }).click();
  const deleted = page.waitForResponse((response) => response.request().method() === "DELETE");
  await page.getByRole("button", { name: "Delete permanently" }).click();
  await deleted;
  const deletingButton = page.getByRole("button", { name: "Deleting…" });
  await expect(deletingButton).toBeDisabled();
  await deletingButton.click({ force: true });
  await expect(deletingButton).toBeDisabled();
  releaseDashboard();

  await expect(page.getByRole("heading", { name: "No planned workout yet" })).toBeVisible();
  await expectDashboardToast(page, "Your planned workout was deleted.");
  await expectSameDocument(page);
  expect(deletes).toHaveLength(1);
});

test("loads the full dashboard page when the first request for it fails after a save", async ({
  page,
  authenticatedPage,
}) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await page.goto("/workouts/new");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  await page.route("**/dashboard", (route) => route.abort("connectionreset"), { times: 1 });
  await page.getByRole("button", { name: "Save workout" }).click();

  await expectDashboardToast(page, "Your manual workout was saved successfully.");
  await expect(page.getByRole("list", { name: "Planned workout exercises" })).toContainText("Barbell Bench Press");
});

test("loads the full dashboard page when it does not answer in time, and never saves twice", async ({
  page,
  authenticatedPage,
}) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await page.goto("/workouts/new");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  const saves = countRequests(page, "POST");
  // The first request never gets an answer.
  await page.route("**/dashboard", () => undefined, { times: 1 });
  await page.clock.install();
  const saved = page.waitForResponse("**/api/workouts/manual");
  await page.getByRole("button", { name: "Save workout" }).click();
  await saved;
  await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await page.clock.fastForward(10_000);

  await expectDashboardToast(page, "Your manual workout was saved successfully.");
  await expect(page.getByRole("list", { name: "Planned workout exercises" })).toContainText("Barbell Bench Press");
  expect(saves).toHaveLength(1);
});

test("stays on the page that the user opens while the dashboard does not answer", async ({
  page,
  authenticatedPage,
}) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await page.goto("/workouts/new");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Add Barbell Bench Press" }).click();
  await page.route("**/dashboard", () => undefined, { times: 1 });
  await page.clock.install();
  const saved = page.waitForResponse("**/api/workouts/manual");
  await page.getByRole("button", { name: "Save workout" }).click();
  await saved;
  await page.getByRole("link", { name: "History", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Workout History" })).toBeVisible();
  await markDocument(page);
  await page.clock.fastForward(20_000);

  await expect(page).toHaveURL("/history");
  await expectSameDocument(page);
});

test("runs a workout on a phone, and only the finished exercises go into History", async ({
  page,
  authenticatedPage,
}) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto("/workouts/new");
  await waitForHydration(page);
  for (const name of ["Barbell Bench Press", "Back Squat", "Cable Curl", "Cable Crunch"]) {
    await page.getByRole("button", { name: `Add ${name}`, exact: true }).click();
  }
  const dock = page.getByRole("region", { name: "Line-up" });
  await expect(dock).toContainText("Cable Crunch");
  await dock.getByRole("button", { name: "Save workout" }).click();
  await expectDashboardToast(page, "Your manual workout was saved successfully.");
  await waitForHydration(page);

  await page.getByRole("button", { name: "Start workout" }).click();
  const board = page.getByRole("list", { name: "Workout in progress" });
  const current = board.locator("[aria-current=step]");
  await expect(current).toContainText("Barbell Bench Press");
  await current.getByRole("button", { name: "Do Barbell Bench Press later" }).click();
  await current.getByRole("button", { name: "Mark Back Squat as done" }).click();
  await current.getByRole("button", { name: "Skip Cable Curl" }).click();
  await current.getByRole("button", { name: "Swap Cable Crunch" }).click();
  await expect(page.getByText("Same muscles", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Plank/u }).click();
  await expect(current).toContainText("Plank");

  // The phone locks, and the browser loads the page again.
  await page.reload();
  await waitForHydration(page);
  await expect(current).toContainText("Plank");
  await current.getByRole("button", { name: "Mark Plank as done" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: /Cable Curl/u })).not.toBeChecked();
  await page.getByRole("button", { name: "Record 2 exercises" }).click();
  await page.getByRole("button", { name: "Finish now" }).click();
  await expect(page.getByRole("heading", { name: "No planned workout yet" })).toBeVisible();

  await page.goto("/history");
  await waitForHydration(page);
  await page.getByRole("button", { name: "Show details" }).click();
  await expect(page.getByText("Back Squat")).toBeVisible();
  await expect(page.getByText("Plank")).toBeVisible();
  await expect(page.getByText("Cable Curl")).toHaveCount(0);
  await expect(page.getByText("Barbell Bench Press")).toHaveCount(0);
});
