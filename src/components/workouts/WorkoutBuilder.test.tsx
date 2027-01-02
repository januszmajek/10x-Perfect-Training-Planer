import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import WorkoutBuilder from "@/components/workouts/WorkoutBuilder";
import { DEFAULT_WORKOUT_CATALOGUE_NAVIGATION } from "@/lib/workout-catalogue-navigation";
import { EXERCISE_IDS, recoveryCatalogueExercises } from "@/test/ui/workout-fixtures";
import { openCatalogue } from "@/test/ui/planning";

// Tests run outside Astro, so its client router cannot load here.
vi.mock("astro:transitions/client", () => ({ navigate: vi.fn() }));

const PREFERENCES_PATH = "/api/workouts/ai/preferences";
const GENERATE_PATH = "/api/workouts/ai/generate";
const ERROR_TEXT = "Your preference could not be saved. This draft is unchanged; try again.";

interface Call {
  path: string;
  body: { exerciseId?: string; preference?: string | null };
  init: RequestInit;
  respond: (status?: number) => Promise<void>;
  drop: () => Promise<void>;
}

let calls: Call[];

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((path: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as Call["body"];
      return new Promise((resolve, reject) => {
        calls.push({
          path,
          body,
          init,
          respond: (status = 200) =>
            act(async () => {
              const value =
                status === 200 ? { preference: body.preference } : { code: "unauthenticated", requestId: "request-1" };
              resolve(new Response(JSON.stringify(value), { status }));
              await new Promise((done) => setTimeout(done, 0));
            }),
          drop: () =>
            act(async () => {
              reject(new TypeError("Failed to fetch"));
              await new Promise((done) => setTimeout(done, 0));
            }),
        });
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderBuilder(initialPreferences: Record<string, "liked" | "dont_suggest"> | null = {}) {
  const view = render(
    <WorkoutBuilder
      locale="en"
      catalogue={recoveryCatalogueExercises}
      credentialConfigured
      initialCatalogueNavigation={DEFAULT_WORKOUT_CATALOGUE_NAVIGATION}
      initialCurrentPlan={null}
      initialPreferences={initialPreferences}
    />,
  );
  openCatalogue();
  return view;
}

const button = (name: string) => screen.getByRole("button", { name });
const pressed = (name: string) => button(name).getAttribute("aria-pressed");
const sent = () => calls.map(({ path, body }) => [path, body.exerciseId, body.preference]);

test("shows every tap at once, keeps focus, and saves other exercises without waiting", async () => {
  const user = userEvent.setup();
  renderBuilder();
  await user.click(button("Like Barbell Bench Press"));
  expect(pressed("Like Barbell Bench Press")).toBe("true");
  expect(document.activeElement).toBe(button("Like Barbell Bench Press"));
  expect(button("Like Barbell Bench Press").disabled).toBe(false);

  await user.click(button("Don't recommend Cable Row"));
  expect(pressed("Don't recommend Cable Row")).toBe("true");
  expect(sent()).toEqual([
    [PREFERENCES_PATH, EXERCISE_IDS.benchPress, "liked"],
    [PREFERENCES_PATH, EXERCISE_IDS.cableRow, "dont_suggest"],
  ]);
});

test("Like then Don't recommend leaves exactly one pressed button and saves in order", async () => {
  const user = userEvent.setup();
  renderBuilder();
  await user.click(button("Like Cable Row"));
  await user.click(button("Don't recommend Cable Row"));
  expect([pressed("Like Cable Row"), pressed("Don't recommend Cable Row")]).toEqual(["false", "true"]);
  await calls[0].respond();
  expect([pressed("Like Cable Row"), pressed("Don't recommend Cable Row")]).toEqual(["false", "true"]);
  await calls[1].respond();
  expect(calls.map(({ body }) => body.preference)).toEqual(["liked", "dont_suggest"]);
});

test("a dropped connection and a 401 restore the confirmed value and announce each error", async () => {
  const user = userEvent.setup();
  renderBuilder({ [EXERCISE_IDS.cableRow]: "liked" });
  await user.click(button("Don't recommend Cable Row"));
  await user.click(button("Like Bodyweight Squat"));
  await calls[0].drop();
  const alert = screen.getByRole("alert");
  const firstMessage = alert.firstElementChild;
  expect(alert.textContent).toBe(ERROR_TEXT);
  expect([pressed("Like Cable Row"), pressed("Don't recommend Cable Row")]).toEqual(["true", "false"]);
  expect(pressed("Like Bodyweight Squat")).toBe("true");

  await calls[1].respond(401);
  expect(pressed("Like Bodyweight Squat")).toBe("false");
  expect(screen.getByRole("alert").textContent).toBe(ERROR_TEXT);
  expect(screen.getByRole("alert").firstElementChild).not.toBe(firstMessage);
  expect(document.activeElement).toBe(button("Like Bodyweight Squat"));
});

test("an AI proposal waits until Don't recommend is stored", async () => {
  const user = userEvent.setup();
  renderBuilder();
  await user.click(button("Don't recommend Cable Row"));
  await user.click(button("Generate workout"));
  expect(button("Generating…").disabled).toBe(true);
  expect(calls.map(({ path }) => path)).toEqual([PREFERENCES_PATH]);
  await calls[0].respond();
  await waitFor(() => {
    expect(calls.map(({ path }) => path)).toEqual([PREFERENCES_PATH, GENERATE_PATH]);
  });
});

test("an AI proposal is not requested when Don't recommend could not be stored", async () => {
  const user = userEvent.setup();
  renderBuilder();
  await user.click(button("Don't recommend Cable Row"));
  await user.click(button("Generate workout"));
  await calls[0].drop();
  expect(screen.getByRole("alert").textContent).toBe(ERROR_TEXT);
  expect(calls).toHaveLength(1);
  expect(button("Generate workout").disabled).toBe(false);
  await user.click(button("Generate workout"));
  expect(calls.at(-1)?.path).toBe(GENERATE_PATH);
});

test("a full page change sends a held choice at once, also after a view transition removed the builder", async () => {
  const user = userEvent.setup();
  const { unmount } = renderBuilder();
  await user.click(button("Like Cable Row"));
  await user.click(button("Don't recommend Cable Row"));
  unmount();
  expect(calls).toHaveLength(1);
  window.dispatchEvent(new Event("pagehide"));
  expect(calls.map(({ body }) => body.preference)).toEqual(["liked", "dont_suggest"]);
  expect(calls.every(({ init }) => init.keepalive)).toBe(true);
});

test("a view transition that removes the builder does not stop or reorder the held choice", async () => {
  const user = userEvent.setup();
  const { unmount } = renderBuilder();
  await user.click(button("Like Cable Row"));
  await user.click(button("Don't recommend Cable Row"));
  unmount();
  await calls[0].respond();
  expect(calls.map(({ body }) => body.preference)).toEqual(["liked", "dont_suggest"]);
});

test("hides the controls when the preferences could not be loaded", () => {
  renderBuilder(null);
  expect(screen.queryByRole("button", { name: "Like Cable Row" })).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("could not be loaded");
});
