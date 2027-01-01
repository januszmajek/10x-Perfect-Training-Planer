import type { Locale } from "./locale.ts";
import { commonMessages } from "./messages/common.ts";

/** A muscle code without a label shows the name from the database. */
export function getMuscleLabel(locale: Locale, code: string, databaseName: string): string {
  const labels: Record<string, string> = commonMessages[locale].muscles;
  return Object.hasOwn(labels, code) ? labels[code] : databaseName;
}
