# Edit and Delete a Custom Exercise Implementation Plan

## Overview

The owner of a custom exercise can edit it and delete it. Workouts that contain it stay complete. This plan delivers
roadmap slice S-10 (US-06, FR-021). It builds on the S-09 branch.

## Current State Analysis

- S-09 stores custom exercises in `public.exercises` with `owner_id`. Clients write only through
  `public.create_custom_exercise` (`supabase/migrations/20261230100000_add_custom_exercises.sql`).
- History, recovery, and the current plan read the name and the muscles through `workout_exercises → exercises`. They
  store no copy, so an edit shows everywhere without new code.
- `workout_exercises`, preferences, and AI proposals all restrict the delete of an exercise row.
- `loadWorkoutCatalogue` (`src/lib/planned-workouts.ts`) supplies the pages and the AI generation.

## Desired End State

- Each custom card in the catalogue has an Edit and a Delete button. Preset cards do not.
- An edit changes the name, equipment, and muscles in the list, the draft, saved plans, history, and recovery.
- A deleted exercise is gone from the list and from new selections. The saved plan and history still show it, and the
  plan can still be edited and marked done. Its completed sets still count for recovery.

### Key Discoveries:

- **The plan update deletes all rows and inserts them again** (`20260902120000_create_planned_workout_mutations.sql`).
  A rule in the insert policy against deleted exercises would therefore break each edit of a plan that contains one. The
  rule must be in the save functions, which know the earlier rows.
- **The AI recommender gets recovery and familiarity from catalogue rows.** If deleted exercises are missing from its
  input, their completed sets do not count for recovery.
- **A re-roll sends all earlier exclusions.** These can contain an exercise that the user deleted meanwhile, so only the
  exercises of the draft can be checked strictly.
- **The browser calculates recovery of a new exercise from the catalogue.** After an edit of the primary muscles this is
  not enough, because the muscles that recover can change for all cards.

## What We're NOT Doing

- Restore of a deleted exercise, or a list of deleted exercises.
- Old values in completed workouts, by user decision.
- Edit or delete of presets, and actions in the history screen or on the dashboard.
- AI selection of custom exercises and the push/pull value (S-11).
- A check for parallel edits in two tabs. The last save wins.

## Implementation Approach

A nullable `deleted_at` marks a deleted exercise. The row and its tags stay, so all joins stay correct. Reads for new
selections skip deleted rows, and reads of saved data do not. Writes use the S-09 pattern: a private `SECURITY DEFINER`
function with a public `SECURITY INVOKER` wrapper.

## Critical Implementation Details

- **State sequencing**: Remove a deleted exercise from the draft and from the catalogue in the same update. Otherwise
  the draft contains an unknown ID for one render, and Save turns off.
- **Local database**: Apply the new migration with `pnpm exec supabase migration up --local`. Never reset the database.

## Phase 1: Database

### Overview

The database can edit and delete a custom exercise, and saved workouts stay complete.

### Changes Required:

#### 1. Deletion mark and name rules

**File**: `supabase/migrations/20261230120000_edit_and_delete_custom_exercises.sql`

**Intent**: Mark a custom exercise as deleted and make its name free again.

**Contract**: `exercises.deleted_at timestamptz null`, with a check that a preset never has a value. The index
`exercises_owner_name_key` covers only rows with `deleted_at is null`, but the cascade from `auth.users` still needs an
index that starts with `owner_id` and covers all rows. `create_custom_exercise` ignores deleted names. A create request
for the ID of a deleted exercise raises `CE003`. RLS read policies do not change, so the owner still reads deleted rows.

#### 2. Edit and delete functions

**File**: same migration

**Intent**: Give the owner one safe path for each action.

**Contract**:

- `public.update_custom_exercise(p_exercise_id uuid, p_name text, p_equipment public.equipment_type,
p_primary_muscles text[], p_secondary_muscles text[]) returns uuid`. It has the validation and the name rule of the
  create function, but ignores the exercise itself in the name check. It replaces the tags in the same transaction.
- `public.delete_custom_exercise(p_exercise_id uuid) returns uuid`. It sets `deleted_at` and removes the preference for
  the exercise. A repeated delete succeeds and changes nothing.
- Both use the advisory lock of the create function. A new code `CE002` `not_found` covers an unknown ID, a preset, an
  exercise of another user, and, for the edit only, a deleted exercise. `CE001`, `CE003`, and `CE004` stay the same.
- Share the validation between create and update in one private function. Do not copy it.

#### 3. Save rules

**File**: same migration

**Intent**: A deleted exercise cannot go into a new workout, and it does not block the edit of a saved plan.

**Contract**: The manual save, the AI save functions, and the planned-workout update reject a deleted exercise with their
current validation code. The planned-workout update accepts it when the same workout already contains it. The replacement
path of a manual or an AI save creates a new workout, so it accepts none. The preference function rejects a deleted
exercise with `AR003`. Keep the rest of each function the same.

#### 4. Database tests and types

**Files**: `supabase/tests/database/custom_exercises.test.sql`, `src/types/database.types.ts`

**Intent**: Prove the new rules, and keep the generated types current.

**Contract**: The tests cover each error code, a second user, a preset, name reuse after a delete, an edit to the same
name with other letter case, a repeated delete, direct client writes, and account deletion with a deleted exercise. They
also cover a planned workout with a deleted exercise: update with it, complete it, and find it in history search by
muscle. A save of a new workout with a deleted exercise fails in each save function.

### Success Criteria:

#### Automated Verification:

- Migration applies to the current local data
- Schema lint passes
- Database tests pass
- The three concurrency scripts pass
- Generated types match the schema

---

## Phase 2: Reads and API

### Overview

The app separates "can select" from "can show", and offers routes for the edit and the delete.

### Changes Required:

#### 1. Catalogue reads

**Files**: `src/lib/manual-workout-builder.ts`, `src/lib/planned-workouts.ts`, `src/lib/manual-workouts.ts`

**Intent**: Load deleted exercises only where saved data needs them.

**Contract**: `CatalogueExercise` gets `isDeleted: boolean`. `loadWorkoutCatalogue` returns all rows that the user can
read. `loadWorkoutBuilderData` removes deleted exercises, except those in the current plan.

#### 2. AI boundaries

**Files**: `src/lib/ai-workout-recommender.ts`, `src/lib/ai-workouts.ts`

**Intent**: A deleted exercise is history and never a selection.

**Contract**: Deleted exercises are never candidates, in cold start and with history. This is a separate rule from
`isCustom`, because S-11 removes the `isCustom` rule. They still count for recovery and familiarity. A re-roll with a
deleted exercise in its draft fails with the current validation error, but a deleted exercise in the exclusions is
accepted.

#### 3. Service and routes

**Files**: `src/lib/custom-exercises.ts`, `src/lib/workout-api.ts`, `src/pages/api/exercises/custom.ts`

**Intent**: Expose the two actions with the same protection as the create route.

**Contract**: `PUT` and `DELETE` on `/api/exercises/custom`, in the style of `src/pages/api/workouts/planned.ts`. The
`PUT` body is the create body. The `DELETE` body has exactly `version` and `exerciseId`. `CE002` maps to `not_found` with
status 404. The `PUT` answer is 200 with `{ exercise, recoveringMuscles }`. `recoveringMuscles` is the list of all muscles
that recover now, in the form of `RecoveryMuscleContext`, or null when that read fails after a successful edit. The
`DELETE` answer is 200 with `{ exerciseId }`. New operations: `update_custom_exercise`, `delete_custom_exercise`. Logs
never contain the name.

### Success Criteria:

#### Automated Verification:

- Node tests pass, with new cases for the filters, a deleted exercise that still counts for recovery in AI generation,
  the re-roll rules, both parsers, and each error
- UI tests pass
- Lint passes
- Build passes

---

## Phase 3: UI, browser checks, and documents

### Overview

The user edits and deletes a custom exercise in the builder and in the plan editor.

### Changes Required:

#### 1. Card actions

**Files**: `src/components/workouts/WorkoutCatalogueExerciseCard.tsx`,
`src/components/workouts/WorkoutCataloguePanel.tsx`

**Intent**: Put the two actions where the user sees the exercise.

**Contract**: Edit and Delete icon buttons on custom cards only, in the style of the other icon buttons, with the
exercise name in their accessible labels. They are off while a save runs. The touch target is at least 40 px, the same as
the buttons next to them.

#### 2. Edit form

**File**: `src/components/workouts/CustomExerciseDialog.tsx`

**Intent**: Use the create form for the edit.

**Contract**: An edit mode with the current values, the title "Edit exercise", and the `PUT` request. It keeps the time
limit, the focus rules, and the error messages of the create mode. A repeated edit with the same values is safe, so it
needs no attempt ID and no "possibly saved" message. `not_found` says that the exercise no longer exists. A new "save"
does not add the exercise to the workout.

#### 3. Delete dialog

**File**: `src/components/workouts/CustomExerciseDeleteDialog.tsx` (new)

**Intent**: Prevent an accidental delete.

**Contract**: A native modal `<dialog>` in the style of the discard dialog of `PlannedWorkoutEditor`. It names the
exercise and says that saved workouts and history keep it. It also says when the exercise goes out of the unsaved draft.
Errors stay in the dialog, and the request has a time limit. `not_found` counts as deleted. After the delete, the focus
goes to the "Create exercise" button, because the card is gone.

#### 4. Catalogue and draft state

**Files**: `src/components/hooks/useWorkoutCatalogue.ts`, `src/components/workouts/WorkoutDraftEditor.tsx`,
`src/components/workouts/WorkoutBuilder.tsx`, `src/components/workouts/PlannedWorkoutEditor.tsx`

**Intent**: Keep the list, the draft, and recovery correct without a page load.

**Contract**:

- After an edit, the list keeps its name order, and each card gets its recovery state from `recoveringMuscles`. With
  null, only the edited card changes, by the current rule for a new exercise.
- After a delete, an exercise that is in the saved plan stays in the draft and becomes `isDeleted`. In all other cases it
  leaves the draft through the current remove path, so replace mode and AI feedback stay correct.
- Deleted exercises never show in the list, the counts, or the filter options. The draft panel still shows them.

#### 5. Tests and documents

**Files**: UI tests next to the components, `e2e/custom-exercises.spec.ts`, `docs/reference/contract-surfaces.md`

**Intent**: Protect the user flow and record the contract.

**Contract**: The browser test covers: edit the name and the muscles of an exercise from a completed workout, then see
the new values in history and in recovery; delete an exercise that is in the saved plan, then edit the plan, mark it
done, and find it in history; delete an exercise in an unsaved draft; and create a new exercise with the name of a
deleted one. The document gets `deleted_at`, both functions, `CE002`, both routes, and the save rules.

### Success Criteria:

#### Automated Verification:

- UI tests pass with the new edit, delete, draft, and recovery cases
- Node tests pass
- Browser tests pass
- Lint passes
- Build passes

#### Manual Verification:

- The card buttons and both dialogs are easy to use at 360x720 and 1280x720, with touch and with the keyboard only

**Implementation Note**: Use the "Browser checks by agents" steps in `AGENTS.md` before handoff.

---

## Migration Notes

Deploy the database migration before the Worker. The old Worker works with the new schema. After a Worker rollback, the
old code shows deleted exercises in the list again, but a new workout with them cannot be saved.

## References

- S-09 plan: `context/changes/custom-exercise-create-and-use/plan.md`
- Requirements: `context/foundation/prd.md` (US-06, FR-021)
- Database contracts: `docs/reference/contract-surfaces.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Database

#### Automated

- [x] 1.1 Migration applies to the current local data — a644ddf
- [x] 1.2 Schema lint passes — a644ddf
- [x] 1.3 Database tests pass — a644ddf
- [x] 1.4 The three concurrency scripts pass — a644ddf
- [x] 1.5 Generated types match the schema — a644ddf

### Phase 2: Reads and API

#### Automated

- [x] 2.1 Node tests pass with the new read, AI, and parser cases — 00d99b7
- [x] 2.2 UI tests pass — 00d99b7
- [x] 2.3 Lint passes — 00d99b7
- [x] 2.4 Build passes — 00d99b7

### Phase 3: UI, browser checks, and documents

#### Automated

- [x] 3.1 UI tests pass with the new edit, delete, draft, and recovery cases — f7ca964
- [x] 3.2 Node tests pass — f7ca964
- [x] 3.3 Browser tests pass — f7ca964
- [x] 3.4 Lint passes — f7ca964
- [x] 3.5 Build passes — f7ca964

#### Manual

- [ ] 3.6 The card buttons and both dialogs are easy to use on both sizes, with touch and keyboard
