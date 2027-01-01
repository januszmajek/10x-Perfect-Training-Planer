import type { Page } from "@playwright/test";
import { configureAiProviderKey, expect, test } from "./fixtures";

/** Collects console errors and uncaught errors, which include hydration errors. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function expectIslandsHydrated(page: Page) {
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

async function languageCookie(page: Page) {
  return (await page.context().cookies()).find(({ name }) => name === "ptp-language")?.value;
}

async function expectPolishAccount(page: Page) {
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  await expect(page).toHaveTitle("Konto | Perfect Training Planner");
  await expect(page.getByRole("heading", { level: 1, name: "Ustawienia konta" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Adres e-mail" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Wyloguj się" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pulpit" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Polski" })).toBeChecked();
  await expectIslandsHydrated(page);
}

test("saves Polish with the account and uses it in a second browser", async ({
  page,
  browser,
  baseURL,
  authenticatedPage,
}) => {
  const errors = watchErrors(page);
  await page.goto("/account");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("radio", { name: "English" })).toBeChecked();
  expect(await languageCookie(page)).toBeUndefined();

  await page.getByRole("radio", { name: "Polski" }).check();
  await page.getByRole("button", { name: "Save language" }).click();
  await expect(page.getByText("Twój wybór języka został zapisany.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Zamknij powiadomienie" })).toBeVisible();
  await expectPolishAccount(page);
  expect(await languageCookie(page)).toBe("pl");

  // The saved key shows a date, which the server and the browser must format in the same way.
  await configureAiProviderKey(authenticatedPage.email);
  await page.reload();
  await expectPolishAccount(page);
  await expect(page.getByText(/^Zaktualizowano: .+ UTC$/u)).toBeVisible();
  await page.getByRole("button", { name: "Usuń zapisany klucz OpenRouter" }).click();
  await expect(page.getByText("Usunąć zapisany klucz OpenRouter?")).toBeVisible();
  await page.getByRole("button", { name: "Anuluj" }).click();

  await page.setViewportSize({ width: 360, height: 720 });
  await page.getByRole("button", { name: "Otwórz menu nawigacji" }).click();
  const drawer = page.getByRole("dialog", { name: "Nawigacja po Twojej przestrzeni" });
  await expect(drawer.getByRole("link", { name: "Historia" })).toBeInViewport();
  await expect(drawer.getByRole("link", { name: "Konto" })).toBeInViewport();

  // The second browser is English and has no language cookie, so only the account can make it Polish.
  const context = await browser.newContext({ baseURL, locale: "en-US" });
  const second = await context.newPage();
  const secondErrors = watchErrors(second);
  await second.goto("/auth/signin");
  await second.waitForLoadState("networkidle");
  await second.getByLabel("Email").fill(authenticatedPage.email);
  await second.getByLabel("Password", { exact: true }).fill(authenticatedPage.password);
  await second.getByRole("button", { name: "Sign in" }).click();
  await expect(second).toHaveURL("/dashboard");
  await second.getByRole("link", { name: "Konto" }).click();
  await expectPolishAccount(second);

  await second.getByRole("radio", { name: "English" }).check();
  await second.getByRole("button", { name: "Zapisz język" }).click();
  await expect(second.getByText("Your language was saved.", { exact: true })).toBeVisible();
  await expect(second.locator("html")).toHaveAttribute("lang", "en");
  await expect(second.getByRole("heading", { level: 1, name: "Account Settings" })).toBeVisible();
  expect(await languageCookie(second)).toBe("en");

  expect(errors).toEqual([]);
  expect(secondErrors).toEqual([]);
  await context.close();
});
