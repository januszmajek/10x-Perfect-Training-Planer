<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Edit and Delete a Custom Exercise Implementation Plan

- **Plan**: context/changes/custom-exercise-edit-and-delete/plan.md
- **Scope**: All 3 phases (`git diff feat/custom-exercise-create-and-use...HEAD`)
- **Date**: 2026-12-30
- **Verdict**: APPROVED (round 2: no complaints)
- **Findings**: 0 critical, 0 warnings, 1 observation (F1, fixed in 3117c15); 0 open

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Findings

### F1 — A save that fails because of a deleted exercise gives the wrong instruction

- **Severity**: OBSERVATION (optional)
- **Impact**: LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/workouts/PlannedWorkoutEditor.tsx:31 and :186-188; src/components/workouts/WorkoutBuilder.tsx (`SAVE_ERROR_MESSAGES.validation_failed`)
- **Detail**: Reproduced in Chromium. No data is lost, but the user cannot see the cause.
  - Plan editor (known limit 2): tab 1 deletes a planned exercise, and tab 2 removes it from the plan and saves. Tab 1
    then selects "Overwrite with my changes". The save fails with status 400. The conflict dialog stays open and shows
    only a new support request ID, because the error is behind it. The hidden error says "Review every sets and reps
    value", but all of these values are correct. After the user removes the exercise, the overwrite succeeds.
  - Builder (known limit 1): the answer to a delete is lost, the user cancels, and then saves the draft with the old
    card. The error says "Fix the highlighted prescriptions before saving", but nothing is highlighted. A delete in
    another tab leads to the same server rejection.
- **Fix**: Close the conflict dialog after each failure other than `stale_plan`, and add "If an exercise was deleted elsewhere, remove it from this workout." to both `validation_failed` messages. In a throwaway copy with this change, all 143 UI tests passed; the browser flow was not repeated with it.
- **Decision**: FIXED (the dialog closes, both messages name a deleted exercise, and a UI test)

## Known limits

1. A lost answer and then Cancel leaves the old card until a reload: acceptable. The dialog says that the action failed,
   a retry is safe, and the server rejects a new workout with the deleted exercise.
2. An overwrite fails until the user removes the deleted exercise: acceptable. The draft stays and the user can recover.
   F1 improves the message.

## Checks

| Check                     | Result     |
| ------------------------- | ---------- |
| lint, build               | pass       |
| test:node                 | pass (262) |
| test:ui                   | pass (143) |
| db lint, generated types  | pass       |
| pgTAP                     | pass (390) |
| Three concurrency scripts | pass       |
| test:e2e                  | pass (53)  |

More experiments:

- Replaced functions compared with their latest earlier definitions: only the planned rules changed. Grants are correct.
- Account deletion in all 120 orders of the five public cascades that touch exercises, workouts, or AI history, with deleted
  exercises in a plan, in history, and in a proposal: pass.
- 1200 random parallel steps in 8 sessions (create, edit, delete, save, update, complete, preference): only the expected error codes,
  no deadlock, no duplicate active name, no exercise without a primary muscle.
- A second user gets 404 for the edit and the delete, and reads neither the exercise nor its tags. A foreign origin gets 403.
- The pgTAP tests of the base branch on the new schema: one expected failure, the text of the changed index definition.
- Browser at 360x720 and 1280x720 with an 80-character name: no overflow; the focus starts on Cancel and goes to the
  delete button after a failure.

## Not verified

- A real AI provider call. Unit tests with mocks cover the candidates and the re-roll rules.
- The old Worker as a running process. Only its database tests ran on the new schema.
- Firefox, Safari, a real touch device, and a screen reader. Manual step 3.6 is still open in the plan.
- The hosted database.

## Round 2

Commit 3117c15 corrects F1. No open findings.

- The F1 flow in Chromium at 1280x720: after the rejected overwrite, the conflict dialog closes and the visible error names
  a deleted exercise. The draft stays. After the user removes the exercise, the overwrite succeeds.
- The builder case, a lost answer to a delete and then a save, shows the new message.
- After a network failure, and after a stale save when the latest plan cannot load, the dialog closes and the correct
  error shows. After another stale save with a readable plan, the dialog stays open with the latest plan.
- Checks on 3117c15: lint, build, test:node (262), test:ui (144), and test:e2e (53) pass. The database checks were not
  repeated, because the commit does not change the database.
- Not a finding for this commit: when the conflict dialog opens by itself after a save, the focus goes to the page body after
  it closes, because the save button was disabled at that time. The dialog already opened this way before this change.
