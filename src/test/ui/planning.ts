import { fireEvent, screen, within } from "@testing-library/react";

/** The catalogue opens over the plan. Tests of the catalogue start here. */
export function openCatalogue(): void {
  fireEvent.click(
    screen.getByRole("button", { name: /^(Choose exercises myself|Add exercise|Wybiorę ćwiczenia samodzielnie)$/u }),
  );
}

/** Opens the details of one exercise in the plan: sets, reps, and its actions. */
export function openDraftRow(name: string): void {
  const draft = within(screen.getByRole("list", { name: /^(Workout draft exercises|Ćwiczenia w szkicu treningu)$/u }));
  fireEvent.click(draft.getByRole("button", { name }));
}
