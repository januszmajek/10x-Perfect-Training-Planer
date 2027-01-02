import type { Page } from "@playwright/test";
import { closeCatalogue, configureAiProviderKey, expect, openCatalogue, openDraftRow, test } from "./fixtures";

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
  // The first page remembers the account language for the pages after sign-out.
  expect(await languageCookie(second)).toBe("pl");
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

test.describe("a visitor with a Polish browser", () => {
  test.use({ locale: "pl-PL" });

  async function openForm(page: Page, path: string) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("html")).toHaveAttribute("lang", "pl");
    await expectIslandsHydrated(page);
  }

  test("reads a validation error, a wrong password, and an existing account in Polish", async ({ page }) => {
    const errors = watchErrors(page);
    const email = `e2e-polish-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
    // The shared `authenticatedPage` fixture fills English labels, so this test makes its own account.
    const signUp = async () => {
      await openForm(page, "/auth/signup");
      await page.getByLabel("E-mail").fill(email);
      await page.getByLabel("Hasło", { exact: true }).fill("e2e-local-password");
      await page.getByLabel("Powtórz hasło").fill("e2e-local-password");
      await page.getByRole("button", { name: "Utwórz konto" }).click();
    };

    await signUp();
    await expect(page).toHaveURL("/dashboard");
    // Sign-up makes no account choice, so it saves no language.
    expect(await languageCookie(page)).toBeUndefined();
    await page.context().clearCookies();

    await openForm(page, "/auth/signin");
    await expect(page).toHaveTitle("Zaloguj się");
    await expect(page.getByRole("heading", { level: 1, name: "Zaloguj się" })).toBeVisible();
    await page.getByRole("button", { name: "Zaloguj się" }).click();
    await expect(page.getByText("Podaj adres e-mail")).toBeVisible();
    await expect(page.getByText("Podaj hasło")).toBeVisible();

    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Hasło", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Zaloguj się" }).click();
    await expect(page).toHaveURL("/auth/signin?error=invalid_credentials");
    await expect(page.getByText("Nieprawidłowy e-mail lub hasło")).toBeVisible();
    await expectIslandsHydrated(page);

    await signUp();
    await expect(page).toHaveURL("/auth/signup?error=account_exists");
    await expect(page.getByText("Konto z tym adresem e-mail już istnieje")).toBeVisible();
    await expectIslandsHydrated(page);
    expect(errors).toEqual([]);
  });

  const benchPress = "Wyciskanie sztangi na ławce poziomej";
  const customName = "Łamana deska Test";

  async function createCustomExercise(page: Page, name: string): Promise<Record<string, unknown>> {
    return page.evaluate(async (exerciseName) => {
      const response = await fetch("/api/exercises/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: 2,
          exerciseId: crypto.randomUUID(),
          name: exerciseName,
          equipment: "kettlebell",
          primaryMuscles: ["core"],
          secondaryMuscles: [],
          movementPattern: null,
        }),
      });
      return ((await response.json()) as { exercise: Record<string, unknown> }).exercise;
    }, name);
  }

  /** The preset has its Polish name, and the custom exercise keeps its own name. */
  async function expectPolishExercises(page: Page) {
    await expect(page.getByText(benchPress).first()).toBeVisible();
    await expect(page.getByText(customName).first()).toBeVisible();
    await expect(page.getByText("Barbell Bench Press")).toHaveCount(0);
  }

  test("builds, saves, edits, and completes a workout in Polish", async ({ page }) => {
    const errors = watchErrors(page);
    const email = `e2e-polish-plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
    const toast = (text: string) => expect(page.getByText(text, { exact: true })).toBeVisible({ timeout: 10_000 });
    await openForm(page, "/auth/signup");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Hasło", { exact: true }).fill("e2e-local-password");
    await page.getByLabel("Powtórz hasło").fill("e2e-local-password");
    await page.getByRole("button", { name: "Utwórz konto" }).click();
    await expect(page).toHaveURL("/dashboard");
    await expect(page.getByRole("heading", { name: "Nie masz jeszcze zaplanowanego treningu" })).toBeVisible();

    await openForm(page, "/workouts/new");
    await expect(page.getByRole("heading", { level: 1, name: "Następny trening" })).toBeVisible();
    const created = await createCustomExercise(page, customName);
    expect(Object.keys(created)).not.toContain("namePl");
    expect(Object.keys(created)).not.toContain("englishName");
    await page.reload();
    await expectIslandsHydrated(page);

    await openCatalogue(page);
    const search = page.getByRole("searchbox");
    const addButton = (name: string) => page.getByRole("button", { name: `Dodaj ${name}`, exact: true });
    for (const query of ["sciaganie", "Ściąganie", "lat pulldown"]) {
      await search.fill(query);
      await expect(addButton("Ściąganie drążka wyciągu górnego")).toBeVisible();
      await expect(addButton(benchPress)).toHaveCount(0);
    }
    for (const query of ["ławce poziomej", "lawce poziomej", "barbell bench"]) {
      await search.fill(query);
      await expect(addButton(benchPress)).toBeVisible();
    }
    await expect(page.getByText("Barbell Bench Press")).toHaveCount(0);
    await addButton(benchPress).click();
    await search.fill(customName);
    await addButton(customName).click();
    await closeCatalogue(page);
    await page.getByRole("button", { name: "Zapisz trening" }).click();
    await expect(page).toHaveURL("/dashboard");
    await toast("Twój ręcznie ułożony trening został zapisany.");
    await expect(page.getByRole("heading", { name: "Trening ułożony ręcznie" })).toBeVisible();
    await expectIslandsHydrated(page);
    await expectPolishExercises(page);

    await page.getByRole("link", { name: "Edytuj trening" }).click();
    await expect(page).toHaveURL("/workouts/edit");
    await page.waitForLoadState("networkidle");
    await expectIslandsHydrated(page);
    await openDraftRow(page, benchPress);
    await expect(page.getByRole("button", { name: `Usuń z treningu: ${benchPress}` })).toBeVisible();
    await expect(page.getByText("Barbell Bench Press")).toHaveCount(0);
    await page.getByLabel("Serie").first().fill("4");
    await page.getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect(page).toHaveURL("/dashboard");
    await toast("Twój zaplanowany trening został zaktualizowany.");
    await expect(page.getByText("4 serie × 10 powtórzeń")).toBeVisible();
    await expectIslandsHydrated(page);
    await expectPolishExercises(page);

    await page.clock.install();
    await page.getByRole("button", { name: "Oznacz jako wykonany" }).click();
    await expect(page.getByRole("button", { name: "Cofnij" })).toBeFocused();
    // Skip the real wait for the end of the Undo period.
    await page.clock.fastForward(5_000);
    await toast("Twój trening został oznaczony jako wykonany i trafił do historii.");
    await expect(page.getByRole("heading", { name: "Nie masz jeszcze zaplanowanego treningu" })).toBeVisible();
    expect(errors).toEqual([]);

    await openForm(page, "/history");
    await expect(page).toHaveTitle("Historia | Perfect Training Planner");
    await expect(page.getByRole("heading", { level: 1, name: "Historia treningów" })).toBeVisible();
    await expect(page.getByText("Pokazany 1 trening", { exact: true })).toBeVisible();
    await page.getByText("Sprzęt (wybrane: 0)").click();
    await page.getByRole("checkbox", { name: "Hantle" }).check();
    await expect(page.getByText("Żaden trening nie pasuje do filtrów")).toBeVisible();
    await expect(page).toHaveURL("/history?equipment=dumbbell");
    await page.getByRole("button", { name: "Wyczyść filtry" }).click();
    await expect(page.getByText("Pokazany 1 trening", { exact: true })).toBeVisible();
    await page.getByRole("checkbox", { name: "Sztanga" }).check();
    await expect(page.getByText("Aktywne filtry: Sztanga")).toBeVisible();
    await page.getByRole("button", { name: "Pokaż szczegóły" }).click();
    await expect(page.getByRole("list", { name: "Plan treningu ułożonego ręcznie" })).toBeVisible();
    await expect(page.getByText("4 serie × 10 powtórzeń")).toBeVisible();
    // The filtered page is an API answer.
    await expectPolishExercises(page);
    await page.reload();
    await expectIslandsHydrated(page);
    // The reloaded page is rendered on the server.
    await page.getByRole("button", { name: "Pokaż szczegóły" }).click();
    await expectPolishExercises(page);
    await expect(page.getByText(/^Wykonano \d{1,2} \S+ \d{4}, \d{2}:\d{2}$/u)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("never sees text from the URL", async ({ page }) => {
    const errors = watchErrors(page);
    await openForm(page, "/auth/signin?error=Call%20this%20number");
    await expect(page.getByText("Coś poszło nie tak. Spróbuj ponownie.")).toBeVisible();
    expect(await page.content()).not.toContain("Call this number");
    expect(errors).toEqual([]);
  });
});
