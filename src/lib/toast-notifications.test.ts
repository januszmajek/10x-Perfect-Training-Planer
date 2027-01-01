import assert from "node:assert/strict";
import test from "node:test";
import { LOCALES } from "./i18n/locale.ts";
import {
  consumeToastStatus,
  getToastNotification,
  isToastStatus,
  setToastStatus,
  TOAST_STATUSES,
} from "./toast-notifications.ts";

void test("every supported status resolves to a specific toast notification in both languages", () => {
  for (const status of TOAST_STATUSES) {
    assert.equal(isToastStatus(status), true);
    for (const locale of LOCALES) {
      const notification = getToastNotification(status, locale);
      assert.equal(notification?.status, status);
      assert.ok(notification.title && notification.message);
    }
  }

  assert.deepEqual(getToastNotification("workout-changed", "en"), {
    status: "workout-changed",
    kind: "warning",
    title: "Workout changed",
    message: "Your planned workout changed elsewhere.",
  });
  assert.equal(getToastNotification("saved", "pl")?.message, "Twój klucz OpenRouter został zapisany.");
  assert.equal(getToastNotification(null, "pl"), null);
  assert.equal(isToastStatus("unknown"), false);
});

void test("a flash status is configured for one-time, short-lived delivery", () => {
  let stored: string | undefined;
  let setOptions: Record<string, unknown> | undefined;
  let deleteOptions: Record<string, unknown> | undefined;
  const cookies = {
    get: () => (stored ? { value: stored } : undefined),
    set: (_name: string, value: string, options: Record<string, unknown>) => {
      stored = value;
      setOptions = options;
    },
    delete: (_name: string, options: Record<string, unknown>) => {
      stored = undefined;
      deleteOptions = options;
    },
  } as unknown as Parameters<typeof setToastStatus>[0];

  setToastStatus(cookies, "workout-saved", true);

  assert.equal(stored, "workout-saved");
  assert.deepEqual(setOptions, {
    httpOnly: false,
    maxAge: 60,
    path: "/",
    sameSite: "lax",
    secure: true,
  });
  assert.equal(consumeToastStatus(cookies), "workout-saved");
  assert.equal(stored, undefined);
  assert.deepEqual(deleteOptions, { path: "/" });
  assert.equal(consumeToastStatus(cookies), null);
});

void test("reading without a flash status does not delete one that arrives later", () => {
  let deleted = false;
  const cookies = {
    get: () => undefined,
    set: () => undefined,
    delete: () => {
      deleted = true;
    },
  } as unknown as Parameters<typeof consumeToastStatus>[0];

  assert.equal(consumeToastStatus(cookies), null);
  assert.equal(deleted, false);
});
