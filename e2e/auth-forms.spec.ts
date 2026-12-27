import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const LOCAL_PASSWORD = "e2e-local-password";

async function openForm(page: Page, path: "/auth/signin" | "/auth/signup") {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

async function fillForm(page: Page, email: string, password = LOCAL_PASSWORD) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const confirmation = page.getByLabel("Confirm password");
  if (await confirmation.count()) await confirmation.fill(password);
}

function newEmail(name: string) {
  return `e2e-${name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
}

/** Records each form POST and holds it for a moment, so that the pending state stays on the screen. */
async function holdAuthPosts(page: Page, holdMs = 600) {
  const posts: string[] = [];
  await page.route("**/api/auth/sign{in,up}", async (route) => {
    posts.push(route.request().method());
    await new Promise((resolve) => setTimeout(resolve, holdMs));
    await route.continue();
  });
  return posts;
}

async function signOut(page: Page) {
  await page.context().clearCookies();
}

test("a double tap on sign-up creates the account with one request", async ({ page }) => {
  await openForm(page, "/auth/signup");
  await fillForm(page, newEmail("double"));
  const posts = await holdAuthPosts(page);

  await page.locator("button[type=submit]").evaluate((button: HTMLButtonElement) => {
    button.click();
    setTimeout(() => {
      button.click();
    }, 150);
  });

  await expect(page.getByRole("button", { name: "Creating account..." })).toBeDisabled();
  await expect(page).toHaveURL("/dashboard");
  await expect(page.getByText("Your account was created successfully.", { exact: true })).toBeVisible();
  expect(posts).toEqual(["POST"]);
});

test("sign-in works with Enter after a validation error and a wrong password", async ({ page, authenticatedPage }) => {
  await signOut(page);
  await openForm(page, "/auth/signin");
  await page.getByLabel("Email").press("Enter");
  await expect(page.getByText("Email is required")).toBeVisible();

  await fillForm(page, authenticatedPage.email, "wrong-password");
  await page.getByLabel("Password", { exact: true }).press("Enter");
  await expect(page.getByText("Invalid login credentials")).toBeVisible();
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);

  await fillForm(page, authenticatedPage.email);
  const posts = await holdAuthPosts(page);
  await page.getByLabel("Password", { exact: true }).press("Enter");
  await page.getByLabel("Password", { exact: true }).press("Enter");
  await expect(page.getByRole("button", { name: "Signing in..." })).toBeDisabled();
  await expect(page).toHaveURL("/dashboard");
  expect(posts).toEqual(["POST"]);
});

test("a dropped connection keeps the form, and the next try works", async ({ page, authenticatedPage }) => {
  await signOut(page);
  await openForm(page, "/auth/signin");
  await fillForm(page, authenticatedPage.email);
  await page.route("**/api/auth/signin", (route) => route.abort("connectionreset"), { times: 1 });

  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("The connection was lost. Check your network and try again.")).toBeVisible();
  await expect(page).toHaveURL("/auth/signin");
  await expect(page.getByLabel("Email")).toHaveValue(authenticatedPage.email);

  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/dashboard");
});

test("Back during a request shows a form that works", async ({ page, authenticatedPage }) => {
  await signOut(page);
  await openForm(page, "/auth/signup");
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await fillForm(page, authenticatedPage.email);
  await page.route("**/api/auth/signin", () => undefined, { times: 1 });
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Signing in..." })).toBeDisabled();

  await page.goBack();
  await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled();
  await page.waitForLoadState("networkidle");
  await page.goForward();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await page.waitForLoadState("networkidle");
  await fillForm(page, authenticatedPage.email);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/dashboard");
});

test("fields filled before the scripts load are accepted", async ({ page, authenticatedPage }) => {
  await signOut(page);
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/SignInForm/u, async (route) => {
    await released;
    await route.continue();
  });
  await page.goto("/auth/signin", { waitUntil: "commit" });
  await fillForm(page, authenticatedPage.email);
  release();
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);

  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/dashboard");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("sign-up and sign-in work", async ({ page }) => {
    const email = newEmail("no-js");
    await page.goto("/auth/signup");
    await fillForm(page, email);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL("/dashboard");

    await signOut(page);
    await page.goto("/auth/signin");
    await fillForm(page, email);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL("/dashboard");
  });
});

test.describe("early load of the dashboard scripts", () => {
  const DASHBOARD_COMPONENT = /(?:MobileNavigation|StatusToast|PlannedWorkoutSummary)\b/u;

  function recordDashboardScripts(page: Page) {
    const scripts: string[] = [];
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (DASHBOARD_COMPONENT.test(pathname)) scripts.push(pathname);
    });
    return scripts;
  }

  test("starts with the first typed character and loads no private data", async ({ page }) => {
    const scripts = recordDashboardScripts(page);
    await openForm(page, "/auth/signin");
    expect(scripts).toHaveLength(0);

    const requests: string[] = [];
    page.on("request", (request) => requests.push(`${request.method()} ${request.resourceType()}`));
    await page.getByLabel("Email").pressSequentially("a");
    await expect.poll(() => new Set(scripts).size).toBe(3);
    await page.waitForLoadState("networkidle");
    expect(new Set(requests)).toEqual(new Set(["GET script"]));
  });

  test("does not start when the browser saves data", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "connection", { value: { saveData: true } });
    });
    const scripts = recordDashboardScripts(page);
    await openForm(page, "/auth/signin");
    await page.getByLabel("Email").pressSequentially("user@example.test");
    await page.waitForLoadState("networkidle");
    expect(scripts).toHaveLength(0);
  });

  test("a failed early load does not break the dashboard", async ({ page, authenticatedPage }) => {
    await signOut(page);
    await openForm(page, "/auth/signin");
    let failing = true;
    // Astro requests a failed component again with a new URL, but not a failed dependency of that component.
    await page.route("**/*", (route) => {
      const request = route.request();
      const isDependency = request.resourceType() === "script" && !DASHBOARD_COMPONENT.test(request.url());
      return failing && isDependency ? route.abort("connectionreset") : route.continue();
    });
    const failed = page.waitForEvent("requestfailed");
    await fillForm(page, authenticatedPage.email);
    await failed;
    await page.waitForLoadState("networkidle");
    failing = false;

    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL("/dashboard");
    await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  });
});
