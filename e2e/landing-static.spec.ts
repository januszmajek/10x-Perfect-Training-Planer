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
