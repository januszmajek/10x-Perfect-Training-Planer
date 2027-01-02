import type { Page } from "@playwright/test";
import {
  closeCatalogue,
  expect,
  loadWorkoutFixture,
  openCatalogue,
  seedCompletedHistoryFixture,
  test,
} from "./fixtures";

async function waitForHydration(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

function sidebarLink(page: Page, name: string) {
  return page.locator("aside:visible").getByRole("link", { name, exact: true });
}

/** Records each request for a page path. Prefetches and clicks both count. */
function recordPageRequests(page: Page, pathname: string) {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === pathname) requests.push(request.url());
  });
  return requests;
}

async function openByLink(page: Page, name: string, heading: string) {
  await sidebarLink(page, name).click();
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  await waitForHydration(page);
}

async function prefetchByHover(page: Page, name: string, pathname: string) {
  const response = page.waitForResponse((candidate) => new URL(candidate.url()).pathname === pathname);
  await sidebarLink(page, name).hover();
  const prefetched = await response;
  await page.waitForLoadState("networkidle");
  return prefetched;
}

// This test also protects the handover to the ClientRouter. If an Astro upgrade changes `astro:before-preparation`,
// the click still works, but it loads the page a second time.
test("loads a page once for a hover and a click", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await waitForHydration(page);
  const requests = recordPageRequests(page, "/history");

  await prefetchByHover(page, "History", "/history");
  expect(requests).toHaveLength(1);
  await openByLink(page, "History", "Workout History");

  await expect(page).toHaveURL("/history");
  expect(requests).toHaveLength(1);
});

test("does not use a prefetched page after a write", async ({ page, authenticatedPage }) => {
  await waitForHydration(page);
  await prefetchByHover(page, "History", "/history");

  const [exercise] = loadWorkoutFixture();
  seedCompletedHistoryFixture(authenticatedPage.email, exercise);
  // The server rejects this body, but the page must treat every write request as a data change.
  await page.evaluate(() => fetch("/api/workouts/manual", { method: "POST", body: "{}" }));
  await openByLink(page, "History", "Workout History");

  await expect(page.getByRole("listitem").filter({ hasText: "Manual workout" })).toHaveCount(1);
});

test("does not use a page whose prefetch was running during a write", async ({ page, authenticatedPage }) => {
  await waitForHydration(page);
  const requests = recordPageRequests(page, "/history");
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/history",
    async (route) => {
      const response = await route.fetch();
      await released;
      // The click can abort this request first.
      await route.fulfill({ response }).catch(() => undefined);
    },
    { times: 1 },
  );
  await sidebarLink(page, "History").hover();
  await expect.poll(() => requests.length).toBe(1);

  const [exercise] = loadWorkoutFixture();
  seedCompletedHistoryFixture(authenticatedPage.email, exercise);
  await page.evaluate(() => fetch("/api/workouts/manual", { method: "POST", body: "{}" }));
  release();
  await openByLink(page, "History", "Workout History");

  await expect(page.getByRole("listitem").filter({ hasText: "Manual workout" })).toHaveCount(1);
  expect(requests).toHaveLength(2);
});

test("does not use a prefetched page after a write in another tab", async ({ page, context, authenticatedPage }) => {
  await waitForHydration(page);
  const otherTab = await context.newPage();
  await otherTab.goto("/account");
  await waitForHydration(otherTab);
  await prefetchByHover(page, "History", "/history");

  const [exercise] = loadWorkoutFixture();
  seedCompletedHistoryFixture(authenticatedPage.email, exercise);
  await otherTab.evaluate(() => fetch("/api/workouts/manual", { method: "POST", body: "{}" }));
  await openByLink(page, "History", "Workout History");

  await expect(page.getByRole("listitem").filter({ hasText: "Manual workout" })).toHaveCount(1);
});

test("keeps the toast message for the click when a prefetch comes first", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await page.goto("/account");
  await waitForHydration(page);
  await page.evaluate(() => {
    document.cookie = "ptp-toast-status=workout-changed; Path=/; Max-Age=60; SameSite=Lax";
  });

  const prefetched = await prefetchByHover(page, "Dashboard", "/dashboard");
  expect(prefetched.status()).toBe(204);
  await sidebarLink(page, "Dashboard").click();

  await expect(page.getByText("Your planned workout changed elsewhere.", { exact: true })).toBeVisible();
});

test("limits prefetches for hovers without a click", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await waitForHydration(page);
  await prefetchByHover(page, "Workout", "/workouts/new");
  await prefetchByHover(page, "History", "/history");
  const requests = recordPageRequests(page, "/account");

  await sidebarLink(page, "Account").hover();
  await page.waitForTimeout(500);
  expect(requests).toHaveLength(0);
  await openByLink(page, "Account", "Account Settings");
  expect(requests).toHaveLength(1);
});

test("opens the page when its prefetch fails", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await waitForHydration(page);
  await page.route("**/history", (route) => route.abort("connectionreset"), { times: 1 });
  const failed = page.waitForEvent("requestfailed");
  await sidebarLink(page, "History").hover();
  await failed;

  await openByLink(page, "History", "Workout History");
});

test("restores filtered History and builder pages with Back", async ({ page, authenticatedPage }) => {
  const [exercise] = loadWorkoutFixture();
  seedCompletedHistoryFixture(authenticatedPage.email, exercise);
  await page.reload();
  await waitForHydration(page);
  await openByLink(page, "History", "Workout History");
  const muscles = page.locator("details").filter({ hasText: "Muscles" });
  await muscles.locator("summary").click();
  await muscles.getByLabel("Chest").check();
  await expect(page).toHaveURL("/history?muscle=chest");
  await openByLink(page, "Account", "Account Settings");

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Workout History" })).toBeVisible();
  await expect(page).toHaveURL("/history?muscle=chest");
  await expect(muscles.getByLabel("Chest")).toBeChecked();
  await waitForHydration(page);

  await page.goBack();
  await expect(page).toHaveURL("/history");
  await expect(muscles.getByLabel("Chest")).not.toBeChecked();
  await waitForHydration(page);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();

  await openByLink(page, "Workout", "Next workout");
  await openCatalogue(page);
  await page.getByRole("searchbox").fill("press");
  await expect(page).toHaveURL("/workouts/new?search=press");
  await closeCatalogue(page);
  await openByLink(page, "Account", "Account Settings");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Next workout" })).toBeVisible();
  await waitForHydration(page);
  await openCatalogue(page);
  await expect(page.getByRole("searchbox")).toHaveValue("press");
});

test("loads the page once for the first Back after sign-in", async ({ page, authenticatedPage }) => {
  expect(authenticatedPage.email).toContain("@example.test");
  await waitForHydration(page);
  await openByLink(page, "History", "Workout History");
  await openByLink(page, "Account", "Account Settings");
  const requests = recordPageRequests(page, "/history");

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Workout History" })).toBeVisible();
  await waitForHydration(page);
  expect(requests).toHaveLength(1);

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await waitForHydration(page);
  // The next entry is the sign-up page. The server redirects a signed-in user from it.
  await page.goBack();
  await expect(page).toHaveURL("/dashboard");
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
});

test("reuses an unchanged page on Back between full page loads, but not after a write", async ({
  page,
  authenticatedPage,
}) => {
  const manualWorkouts = page.getByRole("listitem").filter({ hasText: "Manual workout" });
  const transferSize = () =>
    page.evaluate(() => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).transferSize);
  await page.goto("/history");
  await page.goto("/account");
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Workout History" })).toBeVisible();
  expect(await transferSize()).toBe(0);

  await page.goForward();
  await waitForHydration(page);
  const [exercise] = loadWorkoutFixture();
  seedCompletedHistoryFixture(authenticatedPage.email, exercise);
  await page.evaluate(() => fetch("/api/workouts/manual", { method: "POST", body: "{}" }));
  await page.goBack();
  await expect(manualWorkouts).toHaveCount(1);
});

for (const navigation of ["links", "full page loads"] as const) {
  test(`does not show private pages with Back after sign-out (${navigation})`, async ({ page, authenticatedPage }) => {
    const [exercise] = loadWorkoutFixture();
    seedCompletedHistoryFixture(authenticatedPage.email, exercise);
    if (navigation === "links") {
      await waitForHydration(page);
      await openByLink(page, "History", "Workout History");
      await openByLink(page, "Account", "Account Settings");
    } else {
      await page.goto("/history");
      await page.goto("/account");
      await waitForHydration(page);
    }
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL("/");
    await page.waitForLoadState("networkidle");

    for (let step = 0; step < 3; step += 1) {
      await page.goBack();
      await expect(page).toHaveURL(/\/auth\/sign(in|up)$/u);
      await expect(page.getByLabel("Email")).toBeVisible();
      await expect(page.locator("aside")).toHaveCount(0);
      await page.waitForLoadState("networkidle");
    }
  });
}
