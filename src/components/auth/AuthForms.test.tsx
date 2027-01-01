import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SignInForm from "@/components/auth/SignInForm";
import SignUpForm from "@/components/auth/SignUpForm";
import { SUBMIT_RETRY_AFTER_MS } from "@/components/hooks/useSingleSubmit";

/** Email and password of each submit event that the form did not cancel. */
let sent: (FormDataEntryValue | null)[][];

/** Takes the place of the ClientRouter, which handles submit events on the document. */
function receiveSubmit(event: SubmitEvent) {
  if (event.defaultPrevented) return;
  event.preventDefault();
  const data = new FormData(event.target as HTMLFormElement, event.submitter);
  sent.push([data.get("email"), data.get("password")]);
}

beforeEach(() => {
  sent = [];
  document.addEventListener("submit", receiveSubmit);
});

afterEach(() => {
  document.removeEventListener("submit", receiveSubmit);
  vi.useRealTimers();
});

const forms = [
  { name: "sign-in", Form: SignInForm, button: "Sign in", pendingText: "Signing in..." },
  { name: "sign-up", Form: SignUpForm, button: "Create account", pendingText: "Creating account..." },
];

function fillForm() {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "user@example.test" } });
  for (const label of ["Password", "Confirm password"]) {
    const field = screen.queryByLabelText(label);
    if (field) fireEvent.change(field, { target: { value: "secret-password" } });
  }
}

function submitButton() {
  return document.querySelector<HTMLButtonElement>("button[type=submit]");
}

function form() {
  const element = document.querySelector("form");
  if (!element) throw new Error("The form is missing");
  return element;
}

/** Sends the event of the ClientRouter for a form POST and runs the loader that the page left in it. */
function startRouterNavigation({ failed, aborted = false }: { failed: boolean; aborted?: boolean }) {
  const controller = new AbortController();
  if (aborted) controller.abort();
  let ended = false;
  const event = Object.assign(new Event("astro:before-preparation", { cancelable: true }), {
    formData: new FormData(form()),
    sourceElement: submitButton(),
    signal: controller.signal,
    loader: () => {
      if (failed) event.preventDefault();
      return Promise.resolve();
    },
  });
  document.dispatchEvent(event);
  void event.loader().then(() => {
    ended = true;
  });
  return { hasEnded: () => ended };
}

describe.each(forms)("$name form", ({ Form, button, pendingText }) => {
  it("shows the pending state and sends one request for two submits", () => {
    render(<Form locale="en" />);
    fillForm();

    // A submit event skips the disabled button, so this checks the lock itself.
    fireEvent.submit(form());
    fireEvent.submit(form());

    expect(sent).toEqual([["user@example.test", "secret-password"]]);
    expect(submitButton()?.textContent).toBe(pendingText);
    expect(submitButton()?.disabled).toBe(true);
  });

  it("sends one request with the Enter key", async () => {
    const user = userEvent.setup();
    render(<Form locale="en" />);
    fillForm();

    await user.type(screen.getByLabelText("Password"), "{Enter}{Enter}", { initialSelectionStart: 15 });

    expect(sent).toHaveLength(1);
  });

  it("stays usable after a validation error", () => {
    render(<Form locale="en" />);

    fireEvent.click(screen.getByRole("button", { name: button }));
    expect(screen.getByText("Email is required")).toBeTruthy();
    expect(submitButton()?.disabled).toBe(false);
    expect(sent).toHaveLength(0);

    fillForm();
    fireEvent.click(screen.getByRole("button", { name: button }));
    expect(sent).toHaveLength(1);
  });

  it("keeps the form and lets the user try again after a lost connection", async () => {
    render(<Form serverError="unknown" locale="en" />);
    fillForm();
    fireEvent.submit(form());

    const navigation = startRouterNavigation({ failed: true });
    expect(await screen.findByText(/^The connection was lost\./u)).toBeTruthy();
    // The ClientRouter opens the API route with GET when the loader ends.
    expect(navigation.hasEnded()).toBe(false);
    expect(screen.queryByText("Something went wrong. Please try again.")).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe("user@example.test");

    fireEvent.click(screen.getByRole("button", { name: button }));
    expect(sent).toHaveLength(2);
    expect(screen.queryByText(/^The connection was lost\./u)).toBeNull();
  });

  it.each([
    { result: "succeeds", failed: false, aborted: false },
    { result: "is replaced by another navigation", failed: true, aborted: true },
  ])("does not stop the ClientRouter when the request $result", async ({ failed, aborted }) => {
    render(<Form locale="en" />);
    fillForm();
    fireEvent.submit(form());

    const navigation = startRouterNavigation({ failed, aborted });
    await act(() => Promise.resolve());

    expect(navigation.hasEnded()).toBe(true);
    expect(screen.queryByText(/^The connection was lost\./u)).toBeNull();
    expect(submitButton()?.disabled).toBe(true);
  });

  it("unlocks the button when the request hangs", () => {
    vi.useFakeTimers();
    render(<Form locale="en" />);
    fillForm();
    fireEvent.submit(form());

    act(() => {
      vi.advanceTimersByTime(SUBMIT_RETRY_AFTER_MS - 1);
    });
    expect(submitButton()?.disabled).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(submitButton()?.disabled).toBe(false);

    fireEvent.submit(form());
    expect(sent).toHaveLength(2);
  });
});

it("accepts fields that a password manager filled before React started", () => {
  const container = document.createElement("div");
  document.body.append(container);
  container.innerHTML = renderToString(<SignInForm locale="en" />);
  for (const [id, value] of [
    ["email", "user@example.test"],
    ["password", "secret-password"],
  ]) {
    const input = container.querySelector<HTMLInputElement>(`#${id}`);
    if (input) input.value = value;
  }

  render(<SignInForm locale="en" />, { container, hydrate: true });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

  expect(sent).toEqual([["user@example.test", "secret-password"]]);
});

describe("in Polish", () => {
  it("shows the sign-in labels, validation messages, and the server error", () => {
    render(<SignInForm serverError="invalid_credentials" locale="pl" />);

    expect(screen.getByText("Nieprawidłowy e-mail lub hasło")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pokaż hasło" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Zaloguj się" }));
    expect(screen.getByText("Podaj adres e-mail")).toBeTruthy();
    expect(screen.getByText("Podaj hasło")).toBeTruthy();
    expect(sent).toHaveLength(0);
  });

  it("counts the missing password characters with Polish plural forms", () => {
    render(<SignUpForm locale="pl" />);
    const password = screen.getByLabelText("Hasło");

    for (const [value, hint] of [
      ["a", "Dodaj jeszcze 5 znaków"],
      ["abcd", "Dodaj jeszcze 2 znaki"],
      ["abcde", "Dodaj jeszcze 1 znak"],
    ]) {
      fireEvent.change(password, { target: { value } });
      expect(screen.getByText(hint)).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: "Utwórz konto" }));
    expect(screen.getByText("Hasło musi mieć co najmniej 6 znaków")).toBeTruthy();
    expect(screen.getByText("Powtórz hasło, aby je potwierdzić")).toBeTruthy();
  });

  it("counts the missing password characters in English", () => {
    render(<SignUpForm locale="en" />);
    const password = screen.getByLabelText("Password");

    fireEvent.change(password, { target: { value: "abcd" } });
    expect(screen.getByText("2 more characters needed")).toBeTruthy();
    fireEvent.change(password, { target: { value: "abcde" } });
    expect(screen.getByText("1 more character needed")).toBeTruthy();
  });
});
