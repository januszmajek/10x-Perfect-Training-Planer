<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Create and Use a Custom Exercise

- **Plan**: context/changes/custom-exercise-create-and-use/plan.md
- **Scope**: Phases 1–4 of 4
- **Date**: 2026-12-30
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings (must change before merge), 3 observations (optional)

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

All automated checks pass. The manual items 1.6, 2.5, 3.4, and 4.6–4.8 are still open in the plan.

## Findings

### F1 — Account deletion depends on the order of the foreign key triggers

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: supabase/migrations/20261230100000_add_custom_exercises.sql:7
- **Detail**: Deleting a user cascades to `workouts` and to `exercises`. Postgres runs these triggers in the order of
  their names, which contain OIDs as text. If the `exercises` cascade runs first, the restrictive foreign key on
  `workout_exercises.exercise_id` stops the deletion. Rolled-back experiments failed with
  `workout_exercises_exercise_id_fkey` in two cases: with the trigger name `RI_ConstraintTrigger_a_100001`, and with the
  `workouts` foreign key created after the `exercises` one. `pg_dump` writes them in that second order, so a restored
  logical dump has the fault. The three AI tables also use restrictive foreign keys.
- **Fix**: Add a `before delete` row trigger on `public.exercises`. When `old.owner_id` is not null and that user no
  longer exists in `auth.users`, it deletes the owner's `workouts`, `ai_workout_proposals`, and
  `ai_exercise_preferences`. Add a pgTAP case that creates `workouts_user_id_fkey` again before it deletes the account.
  - Strength: Works in each tested order, also for a completed workout. A normal exercise delete stays restricted.
  - Tradeoff: One more trigger function. A new table that restricts exercise deletes must be added to it.
  - Confidence: HIGH — tested in rolled-back transactions.
  - Blind spot: Not tested on the hosted database.
- **Decision**: FIXED (a `security definer` trigger in the same migration, and a pgTAP case for the other cascade order)

### F2 — A create request that never ends locks the page

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/workouts/CustomExerciseDialog.tsx:172
- **Detail**: In a browser test with a request that did not answer, the modal was still open after 45 seconds. Escape
  had no effect and Cancel was disabled. Only a reload ends this state, and a reload deletes the unsaved draft.
- **Fix**: Add `signal: AbortSignal.timeout(...)` to the request, as `src/lib/ai-workout-feedback-client.ts:116` does.
  The current `catch` then shows the retry message, and a retry sends the same ID. Add a UI test.
- **Decision**: FIXED (15-second limit on the create request, and a UI test)

### F3 — Creating the same exercise twice reports success and can record a false swap

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/workouts/WorkoutDraftEditor.tsx:163
- **Detail**: The attempt IDs stay after a success. The same values then send the same ID and get 201, not "name taken".
  In a browser test in replace mode, the dialog closed, replace mode ended, and the draft did not change. In an AI
  draft, `selectExercise` also sends a swap event before `replaceDraftItem` refuses the duplicate (from reading the
  code).
- **Fix**: Call `createAttemptIdsRef.current.clear()` in `addCreatedExercise`.
- **Decision**: FIXED (attempt IDs are cleared after a successful create, and a UI test)

### F4 — A lost answer followed by a changed value gives a misleading message

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/workouts/CustomExerciseDialog.tsx:38
- **Detail**: The server stored the exercise but the answer was lost. The user then changed a muscle and saved again. The
  form said that the name exists, but the exercise was not in the list. F2 makes a lost answer more likely.
- **Fix**: When an earlier attempt with the same name failed without an answer, show: "Your earlier attempt may have been
  saved. Restore the earlier values, or choose a different name."
- **Decision**: FIXED (a separate message when an earlier attempt had no clear answer, and a UI test)

### F5 — No test protects the focus after a failed save

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: e2e/custom-exercises.spec.ts:129
- **Detail**: All 7 UI tests pass when the focus effect of the dialog is disabled, because jsdom keeps the focus on a
  disabled element. The focus itself works in Chromium.
- **Fix**: Add `await expect(chest).toBeFocused()` after the alert check.
- **Decision**: FIXED (focus check in the browser test)
