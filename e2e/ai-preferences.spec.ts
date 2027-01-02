import type { Page } from "@playwright/test";
import { closeCatalogue, configureAiProviderKey, expect, openCatalogue, test } from "./fixtures";

const PREFERENCES_ROUTE = "**/api/workouts/ai/preferences";
const LIKE = "Like Barbell Bench Press";
const DONT_RECOMMEND = "Don't recommend Barbell Bench Press";

async function openBuilder(page: Page) {
  await page.goto("/workouts/new");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await openCatalogue(page);
}

function pressedCount(page: Page) {
  return page.locator('button[aria-label^="Like "][aria-pressed="true"]').count();
}

test("fast preference taps show at once, are all saved, and survive an immediate page change", async ({
  page,
  authenticatedPage,
}) => {
  expect(authenticatedPage.email).toContain("@example.test");
  let saved = 0;
  page.on("response", (response) => {
    if (response.url().endsWith("/api/workouts/ai/preferences") && response.ok()) saved++;
  });
  await openBuilder(page);
  const immediate = await page.evaluate(async (laterExercise) => {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('button[aria-label^="Like "]')]
      .filter((button) => button.getAttribute("aria-label") !== laterExercise)
      .slice(0, 10);
    for (const button of buttons) {
      button.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return buttons.filter((button) => button.getAttribute("aria-pressed") === "true").length;
  }, LIKE);
  expect(immediate).toBe(10);
  await expect.poll(() => saved).toBe(10);

  // The second choice is still held behind the first save when the page goes away.
  await page.evaluate(
    ([like, dontRecommend]) => {
      document.querySelector<HTMLButtonElement>(`button[aria-label="${like}"]`)?.click();
      document.querySelector<HTMLButtonElement>(`button[aria-label="${dontRecommend}"]`)?.click();
      document.querySelector<HTMLAnchorElement>('a[href="/dashboard"]')?.click();
    },
    [LIKE, DONT_RECOMMEND],
  );
  await expect(page).toHaveURL("/dashboard");
  await expect.poll(() => saved).toBe(12);
  await openBuilder(page);
  await expect(page.getByRole("button", { name: DONT_RECOMMEND })).toHaveAttribute("aria-pressed", "true");
  expect(await pressedCount(page)).toBe(10);
});

test("an AI proposal waits for a pending preference, and a failed save goes back with an error", async ({
  page,
  authenticatedPage,
}) => {
  await configureAiProviderKey(authenticatedPage.email);
  const order: string[] = [];
  let releaseSave: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  await page.route(PREFERENCES_ROUTE, async (route) => {
    await held;
    const response = await route.fetch();
    order.push(`preference ${response.status()}`);
    await route.fulfill({ response });
  });
  await page.route("**/api/workouts/ai/generate", async (route) => {
    order.push("generate");
    await route.fulfill({ status: 200, json: { code: "provider_unavailable", requestId: "e2e-provider-failure" } });
  });
  await openBuilder(page);
  await page.getByRole("button", { name: DONT_RECOMMEND }).click();
  await expect(page.getByRole("button", { name: DONT_RECOMMEND })).toHaveAttribute("aria-pressed", "true");
  await closeCatalogue(page);
  await page.getByRole("button", { name: "Generate workout" }).click();
  await expect(page.getByRole("button", { name: "Generating…" })).toBeVisible();
  expect(order).toEqual([]);
  releaseSave?.();
  await expect(page.getByRole("alert")).toContainText("The AI provider is temporarily unavailable");
  expect(order).toEqual(["preference 200", "generate"]);

  await page.unroute(PREFERENCES_ROUTE);
  await page.route(PREFERENCES_ROUTE, (route) => route.abort());
  await openCatalogue(page);
  await page.getByRole("button", { name: LIKE }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Your preference could not be saved." })).toBeVisible();
  await expect(page.getByRole("button", { name: DONT_RECOMMEND })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: LIKE })).toBeFocused();
});
