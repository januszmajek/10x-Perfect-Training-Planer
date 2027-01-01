import { expect, test, type Page } from "@playwright/test";

/** Collects console errors and uncaught errors. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function languageCookie(page: Page) {
  return (await page.context().cookies()).find(({ name }) => name === "ptp-language");
}

async function setLanguageCookie(page: Page, value: string) {
  await page.context().addCookies([{ name: "ptp-language", value, domain: "127.0.0.1", path: "/" }]);
}

async function expectLanding(page: Page, language: "en" | "pl") {
  await expect(page).toHaveURL(language === "pl" ? "/pl/" : "/");
  await expect(page.locator("html")).toHaveAttribute("lang", language);
  await expect(page).toHaveTitle("Perfect Training Planner");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(language === "pl" ? "Trenuj z" : "Train with");
}

test.describe("a Polish browser", () => {
  test.use({ locale: "pl-PL" });

  test("opens the Polish page and keeps the query and the hash", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/?from=mail#top");
    await expect(page).toHaveURL("/pl/?from=mail#top");
    await expect(page.locator("html")).toHaveAttribute("lang", "pl");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^Twórz /u);
    // A cookie that is not a language counts as no cookie.
    await setLanguageCookie(page, "de");
    await page.goto("/");
    await expectLanding(page, "pl");
    expect(errors).toEqual([]);
  });

  test("stays on the English page with an English cookie", async ({ page }) => {
    await setLanguageCookie(page, "en");
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expectLanding(page, "en");
  });

  test("keeps the choice of the language link", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/");
    await expectLanding(page, "pl");

    await page.getByRole("link", { name: "English" }).click();
    await expectLanding(page, "en");
    const cookie = await languageCookie(page);
    expect(cookie).toMatchObject({ value: "en", path: "/", sameSite: "Lax", httpOnly: false, secure: false });
    expect(cookie?.expires).toBeGreaterThan(Date.now() / 1000 + 364 * 24 * 60 * 60);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expectLanding(page, "en");

    await page.getByRole("link", { name: "Polski" }).click();
    await expectLanding(page, "pl");
    expect((await languageCookie(page))?.value).toBe("pl");
    expect(errors).toEqual([]);
  });
});

test.describe("an English browser", () => {
  test.use({ locale: "en-US" });

  test("stays on the English page", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expectLanding(page, "en");
    expect(await languageCookie(page)).toBeUndefined();
    await expect(page.getByRole("link", { name: "Polski" })).toHaveAttribute("hreflang", "pl");
    expect(errors).toEqual([]);
  });

  test("opens the Polish page with a Polish cookie", async ({ page }) => {
    await setLanguageCookie(page, "pl");
    await page.goto("/");
    await expectLanding(page, "pl");
  });

  test("keeps the Polish page at its own address", async ({ page }) => {
    await page.goto("/pl/");
    await page.waitForLoadState("networkidle");
    await expectLanding(page, "pl");
  });
});

test.describe("without JavaScript", () => {
  test.use({ locale: "pl-PL", javaScriptEnabled: false });

  test("does not redirect, and the language links work", async ({ page }) => {
    await page.goto("/");
    await expectLanding(page, "en");
    await page.getByRole("link", { name: "Polski" }).click();
    await expectLanding(page, "pl");
    await page.getByRole("link", { name: "English" }).click();
    await expectLanding(page, "en");
  });
});
