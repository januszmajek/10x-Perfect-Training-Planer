import { expect, test as base, type Page } from "@playwright/test";
import {
  configureAiProviderKey,
  loadCatalogueExercises,
  loadWorkoutFixture,
  seedCompletedHistoryFixture,
} from "./local-fixtures";

const PASSWORD = "e2e-local-password";

interface E2eUser {
  email: string;
  password: string;
}

/** Registers a new account and leaves the page on its dashboard. */
export async function signUp(page: Page, email: string) {
  await page.goto("/auth/signup");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/dashboard");
  await expect(page.getByText("Your account was created successfully.", { exact: true })).toBeVisible();
}

export const test = base.extend<{ authenticatedPage: E2eUser }>({
  authenticatedPage: async ({ page }, use, testInfo) => {
    const email = `e2e-${testInfo.workerIndex}-${testInfo.parallelIndex}-${Date.now()}@example.test`;
    await signUp(page, email);
    // Playwright fixtures use a callback named `use`; it is not a React hook.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use({ email, password: PASSWORD });
  },
});

const catalogue = (page: Page) => page.getByRole("dialog", { name: /^(Add exercise|Dodaj ćwiczenie)$/u });

/** Opens the exercise catalogue over the plan. */
export async function openCatalogue(page: Page) {
  if (await catalogue(page).isVisible()) return;
  await page
    .getByRole("button", {
      name: /^(Choose exercises myself|Add exercise|Wybiorę ćwiczenia samodzielnie|Dodaj ćwiczenie)$/u,
    })
    .click();
  await expect(catalogue(page)).toBeVisible();
}

/** Goes back from the catalogue to the plan. */
export async function closeCatalogue(page: Page) {
  await page.getByRole("button", { name: /^(Show my plan|Pokaż mój plan)/u }).click();
  await expect(catalogue(page)).toBeHidden();
}

/** Adds one exercise and goes back to the plan. */
export async function addExercise(page: Page, name: string) {
  await openCatalogue(page);
  await page.getByRole("button", { name: `Add ${name}`, exact: true }).click();
  await closeCatalogue(page);
}

/** Shows the sets, the reps, and the actions of one exercise in the plan. */
export async function openDraftRow(page: Page, name: string) {
  const row = page
    .getByRole("list", { name: /^(Workout draft exercises|Ćwiczenia w szkicu treningu)$/u })
    .getByRole("button", { name, exact: true });
  if ((await row.getAttribute("aria-expanded")) === "false") await row.click();
}

export { configureAiProviderKey };
export { loadCatalogueExercises, loadWorkoutFixture };
export type { WorkoutFixtureExercise } from "./local-fixtures";
export { seedCompletedHistoryFixture };

export { expect };
