import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import test from "node:test";
import { formatDate, formatNumber, selectPlural } from "./format.ts";
import { LOCALES } from "./locale.ts";

const messagesUrl = new URL("./messages/", import.meta.url);

const areaFiles = (locale: string) => readdirSync(new URL(`${locale}/`, messagesUrl)).sort();

function assertSameShape(english: unknown, other: unknown, path: string) {
  assert.equal(typeof other, typeof english, `${path}: value kind`);
  if (typeof english === "string") {
    assert.notEqual(english.trim(), "", `${path}: empty English text`);
    assert.notEqual((other as string).trim(), "", `${path}: empty text`);
    return;
  }
  if (typeof english === "function") {
    assert.equal((other as () => string).length, english.length, `${path}: parameter count`);
    return;
  }
  assert.ok(english && other && typeof english === "object", `${path}: unsupported value`);
  const source = english as Record<string, unknown>;
  const target = other as Record<string, unknown>;
  assert.deepEqual(Object.keys(target).sort(), Object.keys(source).sort(), `${path}: keys`);
  for (const key of Object.keys(source)) assertSameShape(source[key], target[key], `${path}.${key}`);
}

// The folders are read, so a new area is checked without a change of this test.
void test("every area has the same messages in both languages", async () => {
  const files = areaFiles("en");
  assert.ok(files.length > 0);
  for (const locale of LOCALES) assert.deepEqual(areaFiles(locale), files, `areas of ${locale}`);

  for (const file of files) {
    const area = file.replace(/\.ts$/u, "");
    assert.ok(existsSync(new URL(file, messagesUrl)), `messages/${file} must join the languages`);
    const load = async (locale: string) =>
      ((await import(new URL(`${locale}/${file}`, messagesUrl).href)) as Record<string, unknown>)[area];
    assertSameShape(await load("en"), await load("pl"), area);
  }
});

void test("selects the plural form of each language", () => {
  const polish = { one: "trening", few: "treningi", many: "treningów" };
  const counts = [1, 2, 5, 12, 22, 25];
  assert.deepEqual(
    counts.map((count) => selectPlural("pl", count, polish)),
    ["trening", "treningi", "treningów", "treningów", "treningi", "treningów"],
  );
  assert.equal(selectPlural("pl", 1.5, polish), "treningów");
  const english = { one: "workout", other: "workouts" };
  assert.deepEqual(
    counts.map((count) => selectPlural("en", count, english)),
    ["workout", "workouts", "workouts", "workouts", "workouts", "workouts"],
  );
});

void test("formats dates and numbers by language", () => {
  const date = new Date("2026-03-05T12:00:00.000Z");
  const options = { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" } as const;
  assert.equal(formatDate("en", date, options), "March 5, 2026");
  assert.equal(formatDate("pl", date, options), "5 marca 2026");
  assert.equal(formatNumber("en", 1.5), "1.5");
  assert.equal(formatNumber("pl", 1.5), "1,5");
});
