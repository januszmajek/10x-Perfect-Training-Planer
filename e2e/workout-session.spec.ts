import type { Page } from "@playwright/test";
import { expect, loadCatalogueExercises, test } from "./fixtures";

test.use({ viewport: { width: 360, height: 720 }, hasTouch: true });

const PLAN_PATH = "/api/workouts/planned";

async function startWorkout(page: Page) {
  const exercises = loadCatalogueExercises(["barbell-bench-press", "lat-pulldown", "back-squat", "dead-bug"]);
  const status = await page.evaluate(
    async (ids) => {
      const response = await fetch("/api/workouts/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: 1,
          exercises: ids.map((exerciseId) => ({ exerciseId, sets: 3, reps: 10 })),
          replaceExisting: false,
          expectedWorkoutId: null,
          expectedRevision: null,
        }),
      });
      return response.status;
    },
    exercises.map(({ id }) => id),
  );
  expect(status).toBe(201);
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Start workout" }).click();
  await expect(page).toHaveURL("/workouts/session");
  await expectCurrent(page, exercises[0].name);
  return exercises.map(({ name }) => name);
}

const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

async function expectCurrent(page: Page, name: string) {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
}

test("skips, postpones, replaces, and records only what was done", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  const [bench, pulldown, squat, deadBug] = await startWorkout(page);

  await press(page, "Later");
  await expectCurrent(page, pulldown);
  await press(page, "Skip");
  await expectCurrent(page, squat);
  await press(page, "Undo");
  await expectCurrent(page, pulldown);
  await press(page, "Skip");

  await press(page, "Replace");
  const picker = page.getByRole("dialog", { name: `Instead of ${squat}` });
  await expect(picker.getByRole("heading", { level: 3 }).first()).toHaveText("Same muscles");
  await picker.getByRole("button", { name: /^Leg Press Machine/u }).click();
  await expectCurrent(page, "Leg Press");
  await press(page, "Done");

  // A locked phone can reload the page.
  await page.reload();
  await expectCurrent(page, deadBug);
  await press(page, "Done");
  await expectCurrent(page, bench);
  await press(page, "Done");

  await expect(page.getByText("3 of 4 will go into your history.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: `Record ${pulldown}` })).not.toBeChecked();
  const methods: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith(PLAN_PATH)) methods.push(request.method());
  });
  await page.getByRole("button", { name: "Record 3 exercises" }).dblclick();
  await expect(page).toHaveURL("/dashboard");
  await expect(page.getByRole("heading", { name: "No planned workout yet" })).toBeVisible();
  expect(methods).toEqual(["PUT", "PATCH"]);

  await page.goto("/history");
  const workout = page.getByRole("listitem").filter({ hasText: "Manual workout" });
  await workout.getByRole("button", { name: "Show details" }).click();
  await expect(workout).toContainText("Leg Press");
  await expect(workout).not.toContainText(pulldown);
  await expect(workout).not.toContainText(squat);
});

test("a failed completion after the saved plan can be tried again", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  const names = await startWorkout(page);
  await press(page, "Skip");
  for (const name of names.slice(1)) {
    await expectCurrent(page, name);
    await press(page, "Done");
  }
  let failures = 1;
  await page.route(`**${PLAN_PATH}`, async (route) => {
    if (route.request().method() !== "PATCH" || failures-- <= 0) await route.continue();
    else await route.fulfill({ status: 500, json: { code: "persistence_failed", requestId: "e2e-finish" } });
  });
  await page.getByRole("button", { name: "Record 3 exercises" }).click();
  await expect(page.getByRole("alert")).toContainText("Nothing is lost");

  await page.reload();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Record 3 exercises" }).click();
  await expect(page).toHaveURL("/dashboard");
});

test("keeps the plan when every exercise was skipped", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  for (const name of await startWorkout(page)) {
    await expectCurrent(page, name);
    await press(page, "Skip");
  }
  await expect(page.getByRole("heading", { name: "Nothing to record." })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Record \d/u })).toHaveCount(0);
  await press(page, "Keep the plan for later");
  await expect(page).toHaveURL("/dashboard");
  await expect(page.getByRole("link", { name: "Start workout" })).toBeVisible();
});
