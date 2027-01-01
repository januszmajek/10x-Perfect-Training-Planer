import { expect, test } from "./fixtures";

// The landing page is a static file, so it must be the same for every visitor.
test("the landing page is the same with and without a session and works after sign-out", async ({
  page,
  request,
  authenticatedPage,
}) => {
  const signedOut = await request.get("/");
  // `page.request` sends the session cookies of the signed-in browser.
  const signedIn = await page.request.get("/?error=ignored");
  expect(signedOut.status()).toBe(200);
  expect(signedIn.status()).toBe(200);
  expect(signedIn.headers()["set-cookie"]).toBeUndefined();
  expect(await signedIn.text()).toBe(await signedOut.text());

  await page.getByRole("link", { name: "Perfect Training Planner" }).first().click();
  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "Start planning" }).click();
  await expect(page).toHaveURL("/dashboard");

  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Train with");
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/auth/signin");

  expect(authenticatedPage.email).toContain("@example.test");
});

for (const { language, path, choice } of [
  { language: "pl", path: "/pl/", choice: "Polski" },
  { language: "en", path: "/", choice: "English" },
]) {
  test(`the product link and sign-out open the landing page of the account language: ${language}`, async ({
    page,
    authenticatedPage,
  }) => {
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));

    await page.goto("/account");
    await page.getByRole("radio", { name: choice }).check();
    await page.getByRole("button", { name: "Save language" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    const productLink = page.getByRole("link", { name: "Perfect Training Planner" }).first();
    await expect(productLink).toHaveAttribute("href", path);
    await productLink.click();
    await expect(page).toHaveURL(path);
    await expect(page.locator("html")).toHaveAttribute("lang", language);

    // An old choice on this device does not win over the account.
    const other = language === "pl" ? "en" : "pl";
    await page.context().addCookies([{ name: "ptp-language", value: other, domain: "127.0.0.1", path: "/" }]);
    await page.goto("/account");
    const signOut = page.waitForResponse((response) => response.url().endsWith("/api/auth/signout"));
    await page.getByRole("button", { name: language === "pl" ? "Wyloguj się" : "Sign out" }).click();
    expect((await signOut).headers().location).toBe(path);
    await expect(page).toHaveURL(path);
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    expect(errors).toEqual([]);
    expect(authenticatedPage.email).toContain("@example.test");
  });
}
